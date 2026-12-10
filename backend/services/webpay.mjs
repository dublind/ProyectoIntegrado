import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
// El paquete publica CommonJS con getters; Node no los ve como exports con nombre.
const { Environment, IntegrationApiKeys, IntegrationCommerceCodes, WebpayPlus } = createRequire(
  import.meta.url,
)('transbank-sdk');
import { ApiError, fail } from '../shared/errors.mjs';
import { integer } from '../shared/validation.mjs';
import { one } from '../shared/database.mjs';
import { audit, changeState } from '../shared/audit.mjs';
import { amountDue, enqueueOrder, getOrder, isPaid } from './orders.mjs';
import { notifyPaymentApproved } from './notifications.mjs';

// El link /pago/:token no caduca: sigue vigente hasta que el pedido se paga o se cancela.
// Estos 5 minutos son solo la vida de un intento en el formulario de Transbank.
// Reabrirlo después inicia otro intento y conserva la misma URL.
const TOKEN_TTL_MS = 5 * 60 * 1000;
const WEBPAY_ACTOR = { username: 'webpay' };
const INTEGRATION_HOST = 'webpay3gint.transbank.cl';

// Solo el ambiente de integración. buildForIntegration fija el host de pruebas:
// esta versión no llama a buildForProduction ni usa credenciales de producción.
export function webpaySettings(env = process.env) {
  const mode = String(env.WEBPAY_ENV ?? 'integration')
    .trim()
    .toLowerCase();
  if (mode === 'production' || mode === 'produccion') {
    throw new ApiError(503, 'Webpay de producción no está habilitado. Usa WEBPAY_ENV=integration.');
  }
  if (mode !== 'integration' && mode !== 'integracion') {
    throw new ApiError(503, 'WEBPAY_ENV debe ser integration.');
  }
  const commerceCode =
    String(env.WEBPAY_COMMERCE_CODE ?? '').trim() || IntegrationCommerceCodes.WEBPAY_PLUS;
  const apiKey = String(env.WEBPAY_API_KEY ?? '').trim() || IntegrationApiKeys.WEBPAY;
  return { commerceCode, apiKey, environment: Environment.Integration };
}

export function integrationClient(env = process.env) {
  const settings = webpaySettings(env);
  return WebpayPlus.Transaction.buildForIntegration(settings.commerceCode, settings.apiKey);
}

export function publicBaseUrl(env, req) {
  const configured = String(env.PUBLIC_BASE_URL ?? '').trim();
  if (configured) return originOf(configured);
  const domain = String(env.RAILWAY_PUBLIC_DOMAIN ?? '').trim();
  if (domain) return originOf(domain.includes('://') ? domain : `https://${domain}`);
  const forwarded = req?.headers?.['x-forwarded-proto'];
  const proto = String(forwarded ?? 'http')
    .split(',')[0]
    .trim();
  const host = String(req?.headers?.['x-forwarded-host'] ?? req?.headers?.host ?? '')
    .split(',')[0]
    .trim();
  fail(!host, 'No se pudo armar la URL de retorno de Webpay', 500);
  return originOf(`${proto || 'http'}://${host}`);
}

function originOf(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError(500, 'PUBLIC_BASE_URL no es una URL válida');
  }
  fail(
    url.protocol !== 'http:' && url.protocol !== 'https:',
    'PUBLIC_BASE_URL debe ser http o https',
    500,
  );
  return url.origin;
}

const page = (status, html, changed = false) => ({ status, html, changed });

function saldo(order) {
  const due = amountDue(order) - Number(order.pagado ?? 0);
  if (!(due > 0)) return 0;
  return wholePesos(due, 'Saldo');
}

function wholePesos(value, label) {
  const amount = Number(value);
  fail(!Number.isFinite(amount) || amount <= 0, `${label} inválido`);
  fail(Math.abs(amount - Math.round(amount)) > 0.001, 'Webpay solo cobra pesos enteros');
  const pesos = Math.round(amount);
  fail(pesos > 99999999, `${label} fuera de rango`);
  return pesos;
}

const buyOrder = (id) => `AM${id}`;
const sessionId = (id) => `S${id}`;

function fresh(payment) {
  const created = new Date(payment.webpay_creado).getTime();
  return Number.isFinite(created) && Date.now() - created < TOKEN_TTL_MS;
}

function approved(result) {
  return result?.status === 'AUTHORIZED' && Number(result.response_code) === 0;
}

function sameAmount(payment, result) {
  const authorized = Number(result?.amount);
  return Number.isFinite(authorized) && authorized === Number(payment.monto);
}

function summary(result) {
  if (!result) return null;
  return {
    status: result.status ?? null,
    response_code: result.response_code ?? null,
    authorization_code: result.authorization_code ?? null,
    payment_type_code: result.payment_type_code ?? null,
    card: result.card_detail?.card_number ?? null,
    amount: result.amount ?? null,
    transaction_date: result.transaction_date ?? null,
    buy_order: result.buy_order ?? null,
  };
}

function stored(payment) {
  const value = payment?.webpay_resultado;
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value;
}

async function operatorId(db) {
  const row = (await db.query("SELECT id_operador FROM operador WHERE username='webpay'")).rows[0];
  fail(!row, 'Falta el operador de Webpay', 500);
  return row.id_operador;
}

function assertIntegrationUrl(value) {
  let url;
  try {
    url = new URL(String(value ?? ''));
  } catch {
    fail(true, 'Transbank no entregó una URL de pago válida', 502);
  }
  fail(
    url.protocol !== 'https:' || url.hostname !== INTEGRATION_HOST,
    'Transbank devolvió una URL que no es del ambiente de integración',
    502,
  );
  return url.toString();
}

async function reject(tx, payment, motivo, webpayEstado, remote) {
  const operador = await operatorId(tx);
  await tx.query(
    `UPDATE pago
       SET codigo_estado='RECHAZADO', id_operador_validador=$1, fecha_validacion=now(),
           motivo_rechazo=$2, webpay_estado=$3,
           webpay_resultado=COALESCE($4::jsonb, webpay_resultado)
     WHERE id_pago=$5 AND codigo_estado='PENDIENTE'`,
    [
      operador,
      motivo,
      webpayEstado,
      remote ? JSON.stringify(summary(remote)) : null,
      payment.id_pago,
    ],
  );
  await audit(tx, WEBPAY_ACTOR, 'Rechazar pago Webpay', payment.id_pago, {
    motivo,
    estado: webpayEstado,
  });
}

async function supersedeOthers(tx, paymentId, orderId) {
  const operador = await operatorId(tx);
  const siblings = (
    await tx.query(
      `SELECT * FROM pago
       WHERE id_pedido=$1 AND id_pago<>$2 AND codigo_estado='PENDIENTE'
         AND (enlace_token IS NOT NULL OR webpay_token IS NOT NULL)
       ORDER BY id_pago`,
      [orderId, paymentId],
    )
  ).rows;
  const current = (await tx.query('SELECT enlace_token FROM pago WHERE id_pago=$1', [paymentId]))
    .rows[0];
  for (const sibling of siblings) {
    if (sibling.enlace_token && !current.enlace_token) {
      await tx.query('UPDATE pago SET enlace_token=NULL WHERE id_pago=$1', [sibling.id_pago]);
      await tx.query('UPDATE pago SET enlace_token=$2 WHERE id_pago=$1 AND enlace_token IS NULL', [
        paymentId,
        sibling.enlace_token,
      ]);
      current.enlace_token = sibling.enlace_token;
    } else if (sibling.enlace_token) {
      await tx.query('UPDATE pago SET enlace_token=NULL WHERE id_pago=$1', [sibling.id_pago]);
    }
    await tx.query(
      `UPDATE pago
         SET codigo_estado='RECHAZADO', id_operador_validador=$1, fecha_validacion=now(),
             motivo_rechazo=$2, webpay_estado='ABORTED'
       WHERE id_pago=$3 AND codigo_estado='PENDIENTE'`,
      [operador, 'El pedido ya fue pagado por otro intento de Webpay', sibling.id_pago],
    );
  }
}

// Confirma el pago, pasa el pedido a Pagado y lo encola una sola vez.
// Acepta un TIMEOUT provisional: el cliente alcanzó a pagar y el commit llegó después.
async function finalizeApproved(tx, payment, result) {
  if (!sameAmount(payment, result)) {
    await reject(tx, payment, 'El monto autorizado no coincide con el pedido', 'FAILED', result);
    return false;
  }
  const operador = await operatorId(tx);
  const updated = await tx.query(
    `UPDATE pago
       SET codigo_estado='CONFIRMADO', id_operador_validador=$1, fecha_validacion=now(),
           motivo_rechazo=NULL, webpay_estado='AUTHORIZED', webpay_resultado=$2::jsonb
     WHERE id_pago=$3
       AND (codigo_estado='PENDIENTE' OR (codigo_estado='RECHAZADO' AND webpay_estado='TIMEOUT'))
     RETURNING id_pago`,
    [operador, JSON.stringify(summary(result)), payment.id_pago],
  );
  if (!updated.rows[0]) return false;
  await supersedeOthers(tx, payment.id_pago, payment.id_pedido);
  const order = await getOrder(tx, payment.id_pedido);
  if (isPaid(order) && order.entregados === 0) {
    await changeState(
      tx,
      WEBPAY_ACTOR,
      order.id_pedido,
      'Pagado',
      'Pago Webpay confirmado por Transbank',
    );
  }
  if (isPaid(order)) await notifyPaymentApproved(tx, order.id_pedido, payment.id_pago);
  await enqueueOrder(tx, WEBPAY_ACTOR, order.id_pedido);
  await audit(tx, WEBPAY_ACTOR, 'Confirmar pago Webpay', payment.id_pago, {
    pedido: payment.id_pedido,
    autorizacion: result.authorization_code ?? null,
  });
  return true;
}

async function newAttempt(tx, order, enlace, previousId) {
  const amount = saldo(order);
  fail(amount <= 0, 'El pedido no tiene saldo pendiente', 409);
  await tx.query('UPDATE pago SET enlace_token=NULL WHERE id_pago=$1', [previousId]);
  return one(
    tx,
    `INSERT INTO pago(id_pedido,id_medio_pago,monto,evento,enlace_token)
     VALUES ($1,(SELECT id_medio_pago FROM medio_pago WHERE codigo='WEBPAY'),$2,$3,$4)
     RETURNING *`,
    [order.id_pedido, amount, `webpay-${randomBytes(16).toString('hex')}`, enlace],
  );
}

function linkPayload(payment, base, reused) {
  return {
    enlace: `${base}/pago/${payment.enlace_token}`,
    id_pago: payment.id_pago,
    id_pedido: payment.id_pedido,
    monto: Number(payment.monto),
    reutilizado: reused,
  };
}

// El medio que se ve en Pedidos, mientras no hay un pago confirmado, es medio_preferido.
// Emitir el link es la decisión de cobrar por Webpay: se actualiza aquí, en la misma
// transacción del request, para que la lista no siga diciendo Transferencia.
async function preferWebpay(db, user, order) {
  if (order.medio_preferido === 'WEBPAY') return;
  await db.query(`UPDATE pedido SET medio_preferido='WEBPAY' WHERE id_pedido=$1`, [
    order.id_pedido,
  ]);
  await audit(db, user, 'Pasar pedido a Webpay', order.id_pedido, {
    anterior: order.medio_preferido ?? null,
  });
}

export async function createPaymentLink(db, user, orderId, context = {}) {
  webpaySettings(process.env);
  const base = context.publicBase;
  fail(!base, 'No se pudo armar el link de pago', 500);
  const order = await getOrder(db, integer(orderId, 'Pedido', 1, 2147483647));
  fail(order.tipo === 'retiro', 'Un retiro de envases no se cobra', 409);
  fail(order.nombre_estado === 'Cancelado', 'El pedido está cancelado', 409);
  const amount = saldo(order);
  fail(amount <= 0, 'El pedido no tiene saldo pendiente', 409);
  await db.query('SELECT id_pedido FROM pedido WHERE id_pedido=$1 FOR UPDATE', [order.id_pedido]);
  await preferWebpay(db, user, order);
  const existing = (
    await db.query(
      `SELECT * FROM pago WHERE id_pedido=$1 AND enlace_token IS NOT NULL ORDER BY id_pago DESC LIMIT 1`,
      [order.id_pedido],
    )
  ).rows[0];
  if (existing && existing.codigo_estado !== 'CONFIRMADO') {
    if (
      existing.codigo_estado === 'PENDIENTE' &&
      !existing.webpay_token &&
      Number(existing.monto) !== amount
    ) {
      await db.query('UPDATE pago SET monto=$1 WHERE id_pago=$2', [amount, existing.id_pago]);
      existing.monto = amount;
    }
    return linkPayload(existing, base, true);
  }
  const enlace = randomBytes(32).toString('hex');
  const payment = await one(
    db,
    `INSERT INTO pago(id_pedido,id_medio_pago,monto,evento,enlace_token)
     VALUES ($1,(SELECT id_medio_pago FROM medio_pago WHERE codigo='WEBPAY'),$2,$3,$4)
     RETURNING *`,
    [order.id_pedido, amount, `webpay-${enlace}`, enlace],
  );
  await audit(db, user, 'Crear link Webpay', payment.id_pago, {
    pedido: order.id_pedido,
    monto: amount,
  });
  return linkPayload(payment, base, false);
}

async function startTransaction(tx, client, payment, base) {
  const amount = wholePesos(payment.monto, 'Monto');
  const buy = buyOrder(payment.id_pago);
  const session = sessionId(payment.id_pago);
  const returnUrl = `${base}/api/payments/webpay/retorno`;
  fail(returnUrl.length > 255, 'La URL de retorno de Webpay es demasiado larga', 500);
  const created = await client.create(buy, session, amount, returnUrl);
  const url = assertIntegrationUrl(created?.url);
  const token = String(created?.token ?? '').trim();
  fail(!token || token.length > 64, 'Transbank no entregó un token de pago válido', 502);
  await tx.query(
    `UPDATE pago
       SET webpay_token=$1, webpay_buy_order=$2, webpay_session=$3, webpay_url=$4,
           webpay_creado=now(), webpay_estado='INICIADA', numero_comprobante=$6
     WHERE id_pago=$5`,
    [token, buy, session, url, payment.id_pago, buy],
  );
  return page(
    200,
    pageRedirect({
      webpay_url: url,
      webpay_token: token,
      monto: amount,
      id_pedido: payment.id_pedido,
    }),
    true,
  );
}

export async function openPaymentLink(db, client, enlace, context = {}) {
  webpaySettings(process.env);
  const base = context.publicBase;
  fail(!base, 'No se pudo armar la URL de retorno', 500);
  fail(!/^[a-f0-9]{64}$/.test(enlace), 'Link de pago inválido', 404);
  return db.transaction(async (tx) => {
    const located = (await tx.query('SELECT id_pedido FROM pago WHERE enlace_token=$1', [enlace]))
      .rows[0];
    if (!located)
      return page(
        404,
        pageMessage('Link no encontrado', 'Este link de pago no existe o ya no está vigente.'),
      );
    await tx.query('SELECT id_pedido FROM pedido WHERE id_pedido=$1 FOR UPDATE', [
      located.id_pedido,
    ]);
    await tx.query('SELECT id_pago FROM pago WHERE id_pedido=$1 ORDER BY id_pago FOR UPDATE', [
      located.id_pedido,
    ]);
    let payment = (await tx.query('SELECT * FROM pago WHERE enlace_token=$1', [enlace])).rows[0];
    if (!payment)
      return page(
        404,
        pageMessage('Link no encontrado', 'Este link de pago no existe o ya no está vigente.'),
      );
    const order = await getOrder(tx, payment.id_pedido);
    if (order.nombre_estado === 'Cancelado') {
      return page(
        409,
        pageMessage('Pedido cancelado', 'Este pedido fue cancelado y ya no se puede pagar.'),
      );
    }
    if (isPaid(order)) {
      const changed = payment.codigo_estado === 'PENDIENTE';
      if (changed) await reject(tx, payment, 'El pedido ya está pagado', 'ABORTED', null);
      return page(200, pagePaid(order, payment), changed);
    }
    if (payment.codigo_estado === 'CONFIRMADO') return page(200, pagePaid(order, payment));
    if (payment.codigo_estado === 'RECHAZADO') {
      payment = await newAttempt(tx, order, enlace, payment.id_pago);
    } else if (payment.codigo_estado !== 'PENDIENTE') {
      return page(200, pageForClosed(order, payment));
    }
    if (payment.webpay_token && fresh(payment)) return page(200, pageRedirect(payment));
    if (payment.webpay_token) {
      const remote = await safeStatus(client, payment.webpay_token);
      if (approved(remote) && sameAmount(payment, remote)) {
        await finalizeApproved(tx, payment, remote);
        return page(200, pagePaid(await getOrder(tx, payment.id_pedido), payment, remote), true);
      }
      await reject(tx, payment, 'Tiempo de pago agotado en Webpay', 'TIMEOUT', remote);
      payment = await newAttempt(tx, order, enlace, payment.id_pago);
    }
    const amount = saldo(order);
    if (Number(payment.monto) !== amount) {
      await tx.query('UPDATE pago SET monto=$1 WHERE id_pago=$2', [amount, payment.id_pago]);
      payment.monto = amount;
    }
    return startTransaction(tx, client, payment, base);
  });
}

export function classifyReturn(params) {
  const tokenWs = pick(params, 'token_ws');
  const tbk = pick(params, 'TBK_TOKEN');
  const buy = pick(params, 'TBK_ORDEN_COMPRA');
  const session = pick(params, 'TBK_ID_SESION', 'TBK_ID_SESSION');
  if (tokenWs && !tbk) return { kind: 'commit', token: tokenWs, buy, session };
  if (tbk) return { kind: 'abort', token: tbk, alt: tokenWs, buy, session };
  if (buy || session) return { kind: 'timeout', token: '', buy, session };
  return { kind: 'unknown' };
}

function pick(params, ...keys) {
  for (const key of keys) {
    const value = params?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

async function safeStatus(client, token) {
  try {
    return await client.status(token);
  } catch {
    return null;
  }
}

async function findPayment(tx, classified) {
  for (const token of [classified.token, classified.alt].filter(Boolean)) {
    if (token.length > 64) continue;
    const byToken = (await tx.query('SELECT * FROM pago WHERE webpay_token=$1', [token])).rows[0];
    if (byToken) return byToken;
  }
  if (classified.buy && classified.buy.length <= 26) {
    const byBuy = (await tx.query('SELECT * FROM pago WHERE webpay_buy_order=$1', [classified.buy]))
      .rows[0];
    if (byBuy) return byBuy;
  }
  if (classified.session && classified.session.length <= 61) {
    return (
      await tx.query('SELECT * FROM pago WHERE webpay_session=$1 ORDER BY id_pago DESC LIMIT 1', [
        classified.session,
      ])
    ).rows[0];
  }
  return null;
}

async function commitResult(client, token) {
  try {
    return { result: await client.commit(token), uncertain: false };
  } catch {
    const result = await safeStatus(client, token);
    if (!result?.status || result.status === 'INITIALIZED')
      return { result: null, uncertain: true };
    return { result, uncertain: false };
  }
}

export async function completeReturn(db, client, params) {
  const classified = classifyReturn(params);
  if (classified.kind === 'unknown') {
    return page(400, pageMessage('Retorno incompleto', 'Webpay no envió el resultado del pago.'));
  }
  return db.transaction(async (tx) => {
    const located = await findPayment(tx, classified);
    if (!located) {
      return page(
        404,
        pageMessage('Pago no encontrado', 'No encontramos la transacción que devolvió Webpay.'),
      );
    }
    await tx.query('SELECT id_pedido FROM pedido WHERE id_pedido=$1 FOR UPDATE', [
      located.id_pedido,
    ]);
    await tx.query('SELECT id_pago FROM pago WHERE id_pedido=$1 ORDER BY id_pago FOR UPDATE', [
      located.id_pedido,
    ]);
    const payment = (await tx.query('SELECT * FROM pago WHERE id_pago=$1', [located.id_pago]))
      .rows[0];
    const order = await getOrder(tx, payment.id_pedido);
    const paidSibling = (
      await tx.query(
        "SELECT 1 FROM pago WHERE id_pedido=$1 AND id_pago<>$2 AND codigo_estado='CONFIRMADO' LIMIT 1",
        [payment.id_pedido, payment.id_pago],
      )
    ).rows[0];

    if (classified.kind === 'commit') {
      const recoverable =
        payment.codigo_estado === 'PENDIENTE' || payment.webpay_estado === 'TIMEOUT';
      if (!recoverable || paidSibling)
        return page(200, pageForClosed(await getOrder(tx, payment.id_pedido), payment));
      const { result, uncertain } = await commitResult(client, classified.token);
      if (uncertain) {
        return page(
          200,
          pageMessage(
            'No pudimos confirmar el pago',
            'Transbank no respondió la confirmación. Si ya pagaste, espera un momento y vuelve a abrir el mismo link.',
            retry(payment.enlace_token),
          ),
        );
      }
      if (approved(result) && sameAmount(payment, result)) {
        await finalizeApproved(tx, payment, result);
        return page(200, pagePaid(await getOrder(tx, payment.id_pedido), payment, result), true);
      }
      const motivo = approved(result)
        ? 'El monto autorizado no coincide con el pedido'
        : 'Transbank rechazó el pago';
      if (payment.codigo_estado === 'PENDIENTE')
        await reject(tx, payment, motivo, 'FAILED', result);
      return page(200, pageRejected(order, payment, motivo), payment.codigo_estado === 'PENDIENTE');
    }

    if (payment.codigo_estado !== 'PENDIENTE') return page(200, pageForClosed(order, payment));
    if (classified.kind === 'timeout') {
      await reject(tx, payment, 'Tiempo agotado en el formulario de Webpay', 'TIMEOUT', null);
      return page(200, pageTimeout(order, payment), true);
    }
    const remote = classified.token ? await safeStatus(client, classified.token) : null;
    await reject(tx, payment, 'Anulado por el cliente en Webpay', 'ABORTED', remote);
    return page(200, pageAbort(order, payment), true);
  });
}

const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );

const money = (value) => '$' + Math.round(Number(value || 0)).toLocaleString('es-CL');

function layout(title, body) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${esc(title)} · AguaMantra</title>
<style>
  body{margin:0;font:16px/1.45 system-ui,sans-serif;background:#f6f7f8;color:#1c1c1c}
  main{max-width:32rem;margin:8vh auto;padding:1.5rem;background:#fff;border:1px solid #e6e6e6;border-top:4px solid #ff262a}
  h1{font-size:1.35rem;font-weight:650;margin:0 0 .75rem}
  p{margin:.5rem 0}
  a,button{display:inline-block;margin-top:1rem;background:#ff262a;color:#fff;text-decoration:none;border:0;border-radius:999px;padding:.7rem 1.1rem;font:inherit;cursor:pointer}
  dl{display:grid;grid-template-columns:auto 1fr;gap:.35rem 1rem;margin:1rem 0}
  dt{color:#666}
  .note{color:#666;font-size:.92rem}
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

function pageMessage(title, text, extra = '') {
  return layout(title, `<h1>${esc(title)}</h1><p>${esc(text)}</p>${extra}`);
}

function retry(enlace) {
  return enlace ? `<a href="/pago/${esc(enlace)}">Intentar de nuevo</a>` : '';
}

function voucher(order, payment, result) {
  const data = result ? summary(result) : stored(payment);
  const card = data?.card ? `<dt>Tarjeta</dt><dd>···· ${esc(data.card)}</dd>` : '';
  const auth = data?.authorization_code
    ? `<dt>Autorización</dt><dd>${esc(data.authorization_code)}</dd>`
    : '';
  const orden = payment.webpay_buy_order || data?.buy_order;
  return `<dl>
    <dt>Pedido</dt><dd>N° ${esc(order.id_pedido)}</dd>
    <dt>Monto</dt><dd>${esc(money(payment.monto))}</dd>
    ${orden ? `<dt>Orden</dt><dd>${esc(orden)}</dd>` : ''}
    ${auth}
    ${card}
  </dl>`;
}

function pagePaid(order, payment, result) {
  return layout(
    'Pago confirmado',
    `<h1>Pago confirmado</h1>
     <p>Recibimos tu pago. Su pedido será entregado mañana.</p>
     ${voucher(order, payment, result)}
     <p class="note">Ambiente de integración de Transbank: no se cobró dinero real.</p>`,
  );
}

function pageRedirect(payment) {
  return layout(
    'Continuar a Webpay',
    `<h1>Continuar a Webpay</h1>
     <p>Pedido N° ${esc(payment.id_pedido)} · ${esc(money(payment.monto))}.</p>
     <p class="note">Ambiente de integración de Transbank. No se cobra dinero real.</p>
     <form id="pagar" method="post" action="${esc(payment.webpay_url)}">
       <input type="hidden" name="token_ws" value="${esc(payment.webpay_token)}">
       <button type="submit">Continuar a Webpay</button>
     </form>
     <script>document.getElementById('pagar').submit()</script>`,
  );
}

function pageRejected(order, payment, motivo) {
  return layout(
    'Pago rechazado',
    `<h1>Pago rechazado</h1>
     <p>${esc(motivo)}. El pedido sigue pendiente de pago.</p>
     ${voucher(order, payment)}
     ${retry(payment.enlace_token)}`,
  );
}

function pageAbort(order, payment) {
  return layout(
    'Pago anulado',
    `<h1>Pago anulado</h1>
     <p>Anulaste el pago en Webpay. El pedido N° ${esc(order.id_pedido)} sigue pendiente.</p>
     ${retry(payment.enlace_token)}`,
  );
}

function pageTimeout(order, payment) {
  return layout(
    'Tiempo agotado',
    `<h1>Tiempo agotado</h1>
     <p>Se agotó el tiempo en el formulario de Webpay. El pedido N° ${esc(order.id_pedido)} sigue pendiente.</p>
     ${retry(payment.enlace_token)}`,
  );
}

function pageForClosed(order, payment) {
  if (payment.codigo_estado === 'CONFIRMADO' || isPaid(order)) return pagePaid(order, payment);
  if (payment.webpay_estado === 'TIMEOUT') return pageTimeout(order, payment);
  if (payment.webpay_estado === 'ABORTED') return pageAbort(order, payment);
  return pageRejected(order, payment, payment.motivo_rechazo || 'El pago no se completó');
}
