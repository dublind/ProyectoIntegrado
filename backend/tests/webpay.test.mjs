import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
const { Environment, IntegrationApiKeys, IntegrationCommerceCodes } = createRequire(
  import.meta.url,
)('transbank-sdk');
import { openDatabase } from '../db.mjs';
import { createServer } from '../server.mjs';
import { integrationClient, webpaySettings } from '../services/webpay.mjs';

let db, server, base, root, webpay;
const cookies = {};

function tokenFor(buyOrder) {
  return `tok${buyOrder}`.padEnd(64, 'a').slice(0, 64);
}

function mockWebpay() {
  const calls = { create: [], commit: [], status: [] };
  const client = {
    calls,
    mode: 'ok',
    async create(buyOrder, sessionId, amount, returnUrl) {
      calls.create.push({ buyOrder, sessionId, amount, returnUrl });
      return {
        token: tokenFor(buyOrder),
        url: 'https://webpay3gint.transbank.cl/webpayserver/initTransaction',
      };
    },
    async commit(token) {
      calls.commit.push(token);
      if (client.mode === 'throw') throw new Error('transacción ya confirmada');
      return resultFor(token, client.mode === 'reject' ? 'FAILED' : 'AUTHORIZED');
    },
    async status(token) {
      calls.status.push(token);
      if (client.mode === 'authorized' || client.mode === 'throw')
        return resultFor(token, 'AUTHORIZED');
      return resultFor(token, 'INITIALIZED');
    },
  };
  function resultFor(token, status) {
    const created = calls.create.find((call) => tokenFor(call.buyOrder) === token);
    const approved = status === 'AUTHORIZED';
    return {
      status,
      response_code: approved ? 0 : -1,
      amount: created?.amount,
      buy_order: created?.buyOrder,
      authorization_code: approved ? '1213' : undefined,
      payment_type_code: approved ? 'VN' : undefined,
      card_detail: { card_number: '6623' },
    };
  }
  return client;
}

before(async () => {
  webpay = mockWebpay();
  db = await openDatabase({ memory: true, password: 'Prueba-local-2026' });
  server = createServer(db, { webpay });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  root = `http://127.0.0.1:${server.address().port}`;
  base = root + '/api';
  for (const name of ['ignacio', 'administrativo', 'chofer']) {
    const res = await fetch(base + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: name, password: 'Prueba-local-2026' }),
    });
    cookies[name] = res.headers.get('set-cookie').split(';')[0];
  }
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

async function call(path, method = 'GET', body, username = 'administrativo', expected = 200) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookies[username] ?? '' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  assert.equal(res.status, expected, JSON.stringify(data));
  return data;
}

const phone = () => '569' + String(Math.floor(Math.random() * 90000000) + 10000000);

async function newOrder(medio = 'WEBPAY', cantidad = 1) {
  const client = await call('/clients', 'POST', {
    nombre: 'Cliente ' + randomUUID().slice(0, 8),
    telefono: phone(),
  });
  const address = await call('/addresses', 'POST', {
    id_cliente: client.id_cliente,
    calle: 'Calle de prueba',
    numero: '10',
    comuna: 'Santiago',
  });
  const order = await call('/orders', 'POST', {
    id_cliente: client.id_cliente,
    id_direccion: address.id_direccion,
    cantidad,
    medio_preferido: medio,
  });
  return order;
}

async function openLink(enlace) {
  const token = enlace.split('/').pop();
  const res = await fetch(`${root}/pago/${token}`);
  const html = await res.text();
  return { status: res.status, html, type: res.headers.get('content-type') };
}

async function retorno(params, method = 'POST') {
  const query = method === 'GET' ? `?${new URLSearchParams(params)}` : '';
  const res = await fetch(`${root}/api/payments/webpay/retorno${query}`, {
    method,
    headers:
      method === 'GET'
        ? { 'sec-fetch-site': 'cross-site', Origin: 'https://webpay3gint.transbank.cl' }
        : {
            'Content-Type': 'application/x-www-form-urlencoded',
            'sec-fetch-site': 'cross-site',
            Origin: 'https://webpay3gint.transbank.cl',
          },
    body: method === 'GET' ? undefined : new URLSearchParams(params),
  });
  const html = await res.text();
  return { status: res.status, html, type: res.headers.get('content-type') };
}

const hiddenToken = (html) => html.match(/name="token_ws" value="([^"]+)"/)?.[1];
const estadoPedido = async (id) =>
  (
    await db.query(
      `SELECT e.nombre_estado FROM pedido p
       JOIN estado_pedido e ON e.id_estado = p.id_estado_actual WHERE p.id_pedido=$1`,
      [id],
    )
  ).rows[0].nombre_estado;
const pagosDe = async (id) =>
  (await db.query('SELECT * FROM pago WHERE id_pedido=$1 ORDER BY id_pago', [id])).rows;
const stopsOf = async (id) =>
  (await db.query('SELECT COUNT(*)::INT n FROM parada WHERE pedido_id=$1', [id])).rows[0].n;

test('credenciales públicas y solo el host de integración', () => {
  const settings = webpaySettings({});
  assert.equal(settings.commerceCode, IntegrationCommerceCodes.WEBPAY_PLUS);
  assert.equal(settings.commerceCode, '597055555532');
  assert.equal(settings.apiKey, IntegrationApiKeys.WEBPAY);
  assert.equal(settings.environment, Environment.Integration);
  const custom = webpaySettings({
    WEBPAY_ENV: 'integration',
    WEBPAY_COMMERCE_CODE: '597055555532',
    WEBPAY_API_KEY: 'llave-de-prueba',
  });
  assert.equal(custom.apiKey, 'llave-de-prueba');
  assert.equal(
    webpaySettings({ WEBPAY_COMMERCE_CODE: '  ', WEBPAY_API_KEY: '' }).commerceCode,
    '597055555532',
  );
  const client = integrationClient({});
  assert.equal(client.options.environment, 'https://webpay3gint.transbank.cl');
  assert.notEqual(client.options.environment, 'https://webpay3g.transbank.cl');
  assert.throws(
    () => webpaySettings({ WEBPAY_ENV: 'production' }),
    (error) => {
      assert.equal(error.status, 503);
      assert.match(error.message, /producción/);
      return true;
    },
  );
});

test('el link se reutiliza y la página redirige a la integración sin llamar dos veces', async () => {
  webpay.mode = 'ok';
  const before = webpay.calls.create.length;
  const order = await newOrder();
  const due = Number(order.cantidad) * Number(order.precio_unitario) + Number(order.recargo ?? 0);
  const first = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  const second = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  assert.equal(second.enlace, first.enlace);
  assert.equal(second.id_pago, first.id_pago);
  assert.equal(second.reutilizado, true);
  assert.equal(Number(first.monto), due);
  assert.equal(first.enlace, `${root}/pago/${first.enlace.split('/').pop()}`);

  const opened = await openLink(first.enlace);
  assert.equal(opened.status, 200);
  assert.match(opened.type, /text\/html/);
  assert.match(opened.html, /webpay3gint\.transbank\.cl/);
  assert.doesNotMatch(opened.html, /webpay3g\.transbank\.cl/);
  assert.equal(hiddenToken(opened.html), tokenFor(`AM${first.id_pago}`));
  assert.equal(webpay.calls.create.length, before + 1);
  assert.equal(webpay.calls.create.at(-1).amount, due);
  assert.equal(webpay.calls.create.at(-1).buyOrder, `AM${first.id_pago}`);
  assert.equal(webpay.calls.create.at(-1).sessionId, `S${first.id_pago}`);
  assert.equal(webpay.calls.create.at(-1).returnUrl, `${root}/api/payments/webpay/retorno`);

  const again = await openLink(first.enlace);
  assert.equal(hiddenToken(again.html), hiddenToken(opened.html));
  assert.equal(webpay.calls.create.length, before + 1);
});

test('commit aprobado pasa el pedido a pagado y un retorno repetido no lo encola de nuevo', async () => {
  webpay.mode = 'ok';
  const commits = webpay.calls.commit.length;
  const order = await newOrder();
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  const opened = await openLink(link.enlace);
  const token = hiddenToken(opened.html);
  const first = await retorno({ token_ws: token });
  assert.equal(first.status, 200);
  assert.match(first.type, /text\/html/);
  assert.match(first.html, /Pago confirmado/);
  assert.match(first.html, /Su pedido será entregado mañana/);
  assert.match(first.html, /1213/);
  assert.equal(await estadoPedido(order.id_pedido), 'Pagado');
  const payment = (await pagosDe(order.id_pedido))[0];
  assert.equal(payment.codigo_estado, 'CONFIRMADO');
  assert.equal(payment.webpay_estado, 'AUTHORIZED');
  const stops = await stopsOf(order.id_pedido);
  assert.equal(stops, 1);
  const second = await retorno({ token_ws: token }, 'GET');
  assert.match(second.html, /Pago confirmado/);
  assert.equal(webpay.calls.commit.length, commits + 1);
  assert.equal(await stopsOf(order.id_pedido), stops);
  assert.equal(
    (await db.query('SELECT COUNT(*)::INT n FROM pago WHERE id_pedido=$1', [order.id_pedido]))
      .rows[0].n,
    1,
  );
});

test('un rechazo de Transbank no libera el pedido', async () => {
  webpay.mode = 'reject';
  const order = await newOrder();
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  const token = hiddenToken((await openLink(link.enlace)).html);
  const result = await retorno({ token_ws: token });
  assert.match(result.html, /Pago rechazado/);
  assert.equal(await estadoPedido(order.id_pedido), 'Pendiente');
  assert.equal((await pagosDe(order.id_pedido))[0].codigo_estado, 'RECHAZADO');
  assert.equal(await stopsOf(order.id_pedido), 0);
  webpay.mode = 'ok';
});

test('anulación y timeout no hacen commit y dejan el pedido pendiente', async () => {
  webpay.mode = 'ok';
  const order = await newOrder();
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  await openLink(link.enlace);
  const payment = (await pagosDe(order.id_pedido))[0];
  const commits = webpay.calls.commit.length;
  const aborted = await retorno({
    TBK_TOKEN: payment.webpay_token,
    TBK_ORDEN_COMPRA: payment.webpay_buy_order,
    TBK_ID_SESION: payment.webpay_session,
  });
  assert.equal(aborted.status, 200);
  assert.match(aborted.html, /Pago anulado/);
  assert.equal(webpay.calls.commit.length, commits);
  assert.equal((await pagosDe(order.id_pedido))[0].webpay_estado, 'ABORTED');
  assert.equal(await estadoPedido(order.id_pedido), 'Pendiente');
  const again = await retorno({
    TBK_TOKEN: payment.webpay_token,
    TBK_ORDEN_COMPRA: payment.webpay_buy_order,
    TBK_ID_SESSION: payment.webpay_session,
  });
  assert.match(again.html, /Pago anulado/);
  assert.equal((await pagosDe(order.id_pedido)).length, 1);

  const other = await newOrder();
  const otherLink = await call(`/payments/${other.id_pedido}/webpay`, 'POST', {});
  await openLink(otherLink.enlace);
  const row = (await pagosDe(other.id_pedido))[0];
  const timed = await retorno({
    TBK_ORDEN_COMPRA: row.webpay_buy_order,
    TBK_ID_SESION: row.webpay_session,
  });
  assert.match(timed.html, /Tiempo agotado/);
  assert.equal(webpay.calls.commit.length, commits);
  assert.equal((await pagosDe(other.id_pedido))[0].webpay_estado, 'TIMEOUT');
  assert.equal(await estadoPedido(other.id_pedido), 'Pendiente');

  const both = await newOrder();
  const bothLink = await call(`/payments/${both.id_pedido}/webpay`, 'POST', {});
  await openLink(bothLink.enlace);
  const bothRow = (await pagosDe(both.id_pedido))[0];
  const errorReturn = await retorno({
    token_ws: bothRow.webpay_token,
    TBK_TOKEN: bothRow.webpay_token,
    TBK_ORDEN_COMPRA: bothRow.webpay_buy_order,
    TBK_ID_SESION: bothRow.webpay_session,
  });
  assert.match(errorReturn.html, /Pago anulado/);
  assert.equal(webpay.calls.commit.length, commits);
  assert.equal((await pagosDe(both.id_pedido))[0].codigo_estado, 'RECHAZADO');
});

test('un token vencido se reemplaza, y si igual vuelve autorizado no se cobra el intento nuevo', async () => {
  webpay.mode = 'ok';
  const order = await newOrder();
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  await openLink(link.enlace);
  const first = (await pagosDe(order.id_pedido))[0];
  await db.query("UPDATE pago SET webpay_creado = now() - interval '6 minutes' WHERE id_pago=$1", [
    first.id_pago,
  ]);
  const creates = webpay.calls.create.length;
  const reopened = await openLink(link.enlace);
  assert.equal(reopened.status, 200);
  assert.match(reopened.html, /Continuar a Webpay/);
  assert.equal(webpay.calls.create.length, creates + 1);
  const rows = await pagosDe(order.id_pedido);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].webpay_estado, 'TIMEOUT');
  assert.equal(rows[1].codigo_estado, 'PENDIENTE');
  const token = hiddenToken(reopened.html);
  assert.equal(token, rows[1].webpay_token);
  assert.notEqual(token, rows[0].webpay_token);

  const late = await retorno({ token_ws: rows[0].webpay_token });
  assert.match(late.html, /Pago confirmado/);
  const after = await pagosDe(order.id_pedido);
  assert.equal(after[0].codigo_estado, 'CONFIRMADO');
  assert.equal(after[1].codigo_estado, 'RECHAZADO');
  assert.equal(await estadoPedido(order.id_pedido), 'Pagado');
  const commits = webpay.calls.commit.length;
  const ignored = await retorno({ token_ws: rows[1].webpay_token });
  assert.equal(webpay.calls.commit.length, commits);
  assert.match(ignored.html, /Pago confirmado|Pago anulado|Pago rechazado/);
  assert.equal(await stopsOf(order.id_pedido), 1);
});

test('si Transbank ya autorizó, reabrir el link no crea otra transacción', async () => {
  webpay.mode = 'ok';
  const order = await newOrder();
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  await openLink(link.enlace);
  const payment = (await pagosDe(order.id_pedido))[0];
  await db.query("UPDATE pago SET webpay_creado = now() - interval '6 minutes' WHERE id_pago=$1", [
    payment.id_pago,
  ]);
  webpay.mode = 'authorized';
  const creates = webpay.calls.create.length;
  const commits = webpay.calls.commit.length;
  const opened = await openLink(link.enlace);
  assert.match(opened.html, /Pago confirmado/);
  assert.equal(webpay.calls.create.length, creates);
  assert.equal(webpay.calls.commit.length, commits);
  assert.equal((await pagosDe(order.id_pedido))[0].codigo_estado, 'CONFIRMADO');
  webpay.mode = 'ok';
});

test('si el commit falla pero el estado ya está autorizado, queda pagado una sola vez', async () => {
  webpay.mode = 'ok';
  const order = await newOrder();
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  const token = hiddenToken((await openLink(link.enlace)).html);
  webpay.mode = 'throw';
  const result = await retorno({ token_ws: token });
  assert.match(result.html, /Pago confirmado/);
  assert.equal(webpay.calls.commit.at(-1), token);
  assert.equal(webpay.calls.status.at(-1), token);
  assert.equal((await pagosDe(order.id_pedido))[0].codigo_estado, 'CONFIRMADO');
  webpay.mode = 'ok';
  const commits = webpay.calls.commit.length;
  await retorno({ token_ws: token }, 'GET');
  assert.equal(webpay.calls.commit.length, commits);
});

test('un link Webpay no se confirma a mano, y producción queda rechazada', async () => {
  const order = await newOrder();
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  await call(
    `/payments/${link.id_pago}/validate`,
    'POST',
    { estado: 'CONFIRMADO' },
    'administrativo',
    409,
  );
  await call(`/payments/${order.id_pedido}/webpay`, 'POST', {}, 'chofer', 403);
  const missing = await openLink(`${root}/pago/${'ab'.repeat(32)}`);
  assert.equal(missing.status, 404);
  const unknown = await retorno({ token_ws: 'b'.repeat(64) });
  assert.equal(unknown.status, 404);
  const empty = await retorno({});
  assert.equal(empty.status, 400);

  const previous = process.env.WEBPAY_ENV;
  process.env.WEBPAY_ENV = 'production';
  try {
    await call(`/payments/${order.id_pedido}/webpay`, 'POST', {}, 'administrativo', 503);
  } finally {
    if (previous === undefined) delete process.env.WEBPAY_ENV;
    else process.env.WEBPAY_ENV = previous;
  }
});

test('un pedido por transferencia recibe link de Webpay, pasa a ese medio y al pagarlo queda pagado', async () => {
  webpay.mode = 'ok';
  const order = await newOrder('TRANSFERENCIA');
  assert.equal(order.medio_preferido, 'TRANSFERENCIA');
  const first = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  const second = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  assert.equal(second.enlace, first.enlace);
  assert.equal(second.reutilizado, true);
  assert.match(first.enlace, /\/pago\/[a-f0-9]{64}$/);
  const medio = (
    await db.query('SELECT medio_preferido FROM pedido WHERE id_pedido=$1', [order.id_pedido])
  ).rows[0].medio_preferido;
  assert.equal(medio, 'WEBPAY');
  const opened = await openLink(first.enlace);
  assert.equal(opened.status, 200);
  assert.match(opened.html, /Continuar a Webpay/);
  const result = await retorno({ token_ws: hiddenToken(opened.html) });
  assert.match(result.html, /Pago confirmado/);
  assert.equal(await estadoPedido(order.id_pedido), 'Pagado');
  const payment = (await pagosDe(order.id_pedido))[0];
  assert.equal(payment.codigo_estado, 'CONFIRMADO');
  assert.equal(payment.webpay_estado, 'AUTHORIZED');
  await call(`/payments/${order.id_pedido}/webpay`, 'POST', {}, 'administrativo', 409);
});

test('registrar transferencia sigue cobrando un pedido impago, con o sin link de Webpay', async () => {
  const plain = await newOrder('TRANSFERENCIA');
  const due = Number(plain.cantidad) * Number(plain.precio_unitario) + Number(plain.recargo ?? 0);
  const directo = await call('/payments', 'POST', {
    id_pedido: plain.id_pedido,
    medio: 'TRANSFERENCIA',
    monto: due,
    comprobante: 'TRF-2800',
    fecha: '2026-12-09',
    evento: randomUUID(),
  });
  await call(`/payments/${directo.id_pago}/validate`, 'POST', { estado: 'CONFIRMADO' });
  assert.equal(await estadoPedido(plain.id_pedido), 'Pagado');
  assert.equal(
    (await db.query('SELECT medio_preferido FROM pedido WHERE id_pedido=$1', [plain.id_pedido]))
      .rows[0].medio_preferido,
    'TRANSFERENCIA',
  );

  const order = await newOrder('TRANSFERENCIA');
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  await call(
    `/payments/${link.id_pago}/validate`,
    'POST',
    { estado: 'CONFIRMADO' },
    'administrativo',
    409,
  );
  const saldo = Number(order.cantidad) * Number(order.precio_unitario) + Number(order.recargo ?? 0);
  const pago = await call('/payments', 'POST', {
    id_pedido: order.id_pedido,
    medio: 'TRANSFERENCIA',
    monto: saldo,
    comprobante: 'TRF-2801',
    fecha: '2026-12-09',
    evento: randomUUID(),
  });
  await call(`/payments/${pago.id_pago}/validate`, 'POST', { estado: 'CONFIRMADO' });
  assert.equal(await estadoPedido(order.id_pedido), 'Pagado');
  const rows = await pagosDe(order.id_pedido);
  assert.equal(rows.find((row) => row.enlace_token).codigo_estado, 'PENDIENTE');
  assert.equal(
    rows.find((row) => row.numero_comprobante === 'TRF-2801').codigo_estado,
    'CONFIRMADO',
  );
});

test('el mismo link, después de un rechazo, inicia otro intento', async () => {
  webpay.mode = 'reject';
  const order = await newOrder();
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  const token = hiddenToken((await openLink(link.enlace)).html);
  await retorno({ token_ws: token });
  webpay.mode = 'ok';
  const creates = webpay.calls.create.length;
  const reopened = await openLink(link.enlace);
  assert.equal(reopened.status, 200);
  assert.match(reopened.html, /Continuar a Webpay/);
  assert.equal(webpay.calls.create.length, creates + 1);
  assert.notEqual(hiddenToken(reopened.html), token);
  const rows = await pagosDe(order.id_pedido);
  assert.equal(rows[0].codigo_estado, 'RECHAZADO');
  assert.equal(rows[1].codigo_estado, 'PENDIENTE');
  assert.equal(rows[1].enlace_token, link.enlace.split('/').pop());
});

test('el link sigue vigente horas después; solo caduca el intento de Transbank', async () => {
  webpay.mode = 'ok';
  const order = await newOrder();
  const link = await call(`/payments/${order.id_pedido}/webpay`, 'POST', {});
  await db.query("UPDATE pago SET fecha_registro = now() - interval '8 hours' WHERE id_pago=$1", [
    link.id_pago,
  ]);
  const creates = webpay.calls.create.length;
  const first = await openLink(link.enlace);
  assert.equal(first.status, 200);
  assert.match(first.html, /Continuar a Webpay/);
  assert.equal(webpay.calls.create.length, creates + 1);
  await db.query(
    "UPDATE pago SET webpay_creado = now() - interval '8 hours' WHERE enlace_token=$1",
    [link.enlace.split('/').pop()],
  );
  const again = await openLink(link.enlace);
  assert.equal(again.status, 200);
  assert.match(again.html, /Continuar a Webpay/);
  assert.equal(webpay.calls.create.length, creates + 2);
  assert.notEqual(hiddenToken(again.html), hiddenToken(first.html));
  const rows = await pagosDe(order.id_pedido);
  assert.equal(rows.at(-1).enlace_token, link.enlace.split('/').pop());
  assert.equal(await estadoPedido(order.id_pedido), 'Pendiente');
});

test('una transferencia con fecha y comprobante deja el pedido pagado; el dueño también puede registrarla', async () => {
  const order = await newOrder('WEBPAY');
  const due = Number(order.cantidad) * Number(order.precio_unitario) + Number(order.recargo ?? 0);
  await call(
    '/payments',
    'POST',
    {
      id_pedido: order.id_pedido,
      medio: 'TRANSFERENCIA',
      monto: due,
      comprobante: 'TRF-1002',
      fecha: '2099-01-01',
      evento: randomUUID(),
    },
    'ignacio',
    400,
  );
  const pago = await call(
    '/payments',
    'POST',
    {
      id_pedido: order.id_pedido,
      medio: 'TRANSFERENCIA',
      monto: due,
      comprobante: 'TRF-1002',
      fecha: '2026-12-09',
      evento: randomUUID(),
    },
    'ignacio',
  );
  await call(`/payments/${pago.id_pago}/validate`, 'POST', { estado: 'CONFIRMADO' }, 'ignacio');
  assert.equal(await estadoPedido(order.id_pedido), 'Pagado');
  const row = (
    await db.query(
      `SELECT codigo_estado, numero_comprobante,
              to_char(fecha_registro AT TIME ZONE 'America/Santiago', 'YYYY-MM-DD') AS dia
       FROM pago WHERE id_pago=$1`,
      [pago.id_pago],
    )
  ).rows[0];
  assert.equal(row.codigo_estado, 'CONFIRMADO');
  assert.equal(row.numero_comprobante, 'TRF-1002');
  assert.equal(row.dia, '2026-12-09');
});
