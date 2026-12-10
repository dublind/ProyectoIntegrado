import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { hashPassword, openDatabase } from '../db.mjs';
import { claveCoincide } from '../services/claves.mjs';
import { createServer } from '../server.mjs';

const clave = 'Prueba-local-2026';
let db, server, base;
const cookies = {};

before(async () => {
  db = await openDatabase({ memory: true, password: clave });
  server = createServer(db);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
  for (const name of ['ignacio', 'administrativo', 'chofer']) {
    const res = await login(name, clave);
    assert.equal(res.status, 200);
    cookies[name] = res.headers.get('set-cookie').split(';')[0];
  }
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

async function login(username, password) {
  return fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

async function call(pathName, method = 'GET', body, username = 'ignacio', expected = 200) {
  const headers = { 'Content-Type': 'application/json' };
  if (username) headers.Cookie = cookies[username] ?? '';
  const res = await fetch(base + pathName, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  assert.equal(res.status, expected, JSON.stringify(data));
  return data;
}

async function newOrder() {
  const c = await call(
    '/clients',
    'POST',
    {
      nombre: 'Cliente ' + randomUUID().slice(0, 8),
      telefono: '569' + String(Math.floor(Math.random() * 90000000) + 10000000),
    },
    'administrativo',
  );
  const d = await call(
    '/addresses',
    'POST',
    {
      id_cliente: c.id_cliente,
      calle: 'Calle de prueba',
      numero: '10',
      comuna: 'Santiago',
    },
    'administrativo',
  );
  return call(
    '/orders',
    'POST',
    {
      id_cliente: c.id_cliente,
      id_direccion: d.id_direccion,
      cantidad: 1,
    },
    'administrativo',
  );
}

test('DEMO_PASSWORD solo siembra una base nueva', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pi-clave-'));
  const inicial = 'Clave-inicial-1';
  const cambiada = 'Clave-cambiada-2';
  const otra = 'Clave-distinta-3';
  try {
    const primera = await openDatabase({ dataDir: dir, password: inicial });
    const hash = (await primera.query("SELECT hash FROM usuario_local WHERE username='ignacio'"))
      .rows[0].hash;
    assert.equal(claveCoincide(hash, inicial), true);
    await primera.query('UPDATE usuario_local SET hash=$1 WHERE username=$2', [
      hashPassword(cambiada),
      'ignacio',
    ]);
    await primera.close();
    const segunda = await openDatabase({ dataDir: dir, password: otra });
    const despues = (await segunda.query("SELECT hash FROM usuario_local WHERE username='ignacio'"))
      .rows[0].hash;
    assert.equal(claveCoincide(despues, cambiada), true);
    assert.equal(claveCoincide(despues, otra), false);
    assert.equal(claveCoincide(despues, inicial), false);
    await segunda.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('dueño, ventas y chofer cambian su clave y se cierran las otras sesiones', async () => {
  for (const username of ['ignacio', 'administrativo', 'chofer']) {
    const otra = await login(username, clave);
    assert.equal(otra.status, 200);
    const cookieOtra = otra.headers.get('set-cookie').split(';')[0];
    const nueva = `Nueva-clave-${username}-1`;
    const changed = await call('/auth/password', 'POST', { actual: clave, nueva }, username);
    assert.deepEqual(changed, { ok: true });
    assert.equal(JSON.stringify(changed).includes(nueva), false);
    assert.equal(
      (await fetch(base + '/auth/me', { headers: { Cookie: cookies[username] } })).status,
      200,
    );
    assert.equal((await fetch(base + '/auth/me', { headers: { Cookie: cookieOtra } })).status, 401);
    assert.equal((await login(username, clave)).status, 401);
    const ingreso = await login(username, nueva);
    assert.equal(ingreso.status, 200);
    const aud = await db.query(
      "SELECT datos::text AS datos FROM auditoria WHERE accion='Cambiar clave' AND entidad=$1",
      [username],
    );
    assert.ok(aud.rows.length >= 1);
    for (const row of aud.rows) {
      assert.equal(row.datos.includes(nueva), false);
      assert.equal(row.datos.includes(clave), false);
    }
    const restored = await fetch(base + '/auth/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookies[username] },
      body: JSON.stringify({ actual: nueva, nueva: clave }),
    });
    assert.equal(restored.status, 200);
    assert.equal((await login(username, clave)).status, 200);
  }
});

test('la clave propia exige la actual, un largo mínimo y que sea distinta', async () => {
  const antes = (await db.query("SELECT hash FROM usuario_local WHERE username='chofer'")).rows[0]
    .hash;
  const mal = await call(
    '/auth/password',
    'POST',
    { actual: 'no-es-la-clave', nueva: 'Otra-clave-larga' },
    'chofer',
    401,
  );
  assert.match(mal.error, /no coincide/);
  const despues = (await db.query("SELECT hash FROM usuario_local WHERE username='chofer'")).rows[0]
    .hash;
  assert.equal(despues, antes);
  await call('/auth/password', 'POST', { actual: clave, nueva: 'corta' }, 'ignacio', 400);
  await call('/auth/password', 'POST', { actual: clave, nueva: clave }, 'ignacio', 400);
  await call('/auth/password', 'POST', { nueva: 'Otra-clave-larga' }, 'ignacio', 400);
  const audMal = await db.query(
    "SELECT COUNT(*)::INT n FROM auditoria WHERE accion='Cambiar clave' AND datos::text LIKE '%no-es-la-clave%'",
  );
  assert.equal(audMal.rows[0].n, 0);
});

test('el dueño restablece la clave de ventas y cierra sus sesiones', async () => {
  const nueva = 'Ventas-clave-nueva-1';
  const sesionVentas = cookies.administrativo;
  try {
    await call('/usuarios/administrativo/clave', 'POST', { nueva }, 'administrativo', 403);
    await call('/usuarios/administrativo/clave', 'POST', { nueva }, 'chofer', 403);
    await call('/usuarios/ignacio/clave', 'POST', { nueva }, 'ignacio', 400);
    await call('/usuarios/chofer/clave', 'POST', { nueva: 'Clave-de-chofer-1' }, 'ignacio', 404);
    await call('/usuarios/administrativo/clave', 'POST', { nueva: 'corta' }, 'ignacio', 400);
    await call('/usuarios', 'GET', undefined, 'administrativo', 403);
    const lista = await call('/usuarios');
    assert.ok(lista.some((u) => u.username === 'administrativo' && u.activo === true));
    assert.equal(JSON.stringify(lista).includes('hash'), false);
    await call('/usuarios/administrativo/clave', 'POST', { nueva });
    assert.equal(
      (await fetch(base + '/auth/me', { headers: { Cookie: sesionVentas } })).status,
      401,
    );
    assert.equal((await login('administrativo', clave)).status, 401);
    assert.equal((await login('administrativo', nueva)).status, 200);
    const aud = await db.query(
      "SELECT datos::text AS datos FROM auditoria WHERE accion='Restablecer clave de ventas'",
    );
    assert.ok(aud.rows.length >= 1);
    assert.equal(JSON.stringify(aud.rows).includes(nueva), false);
  } finally {
    await call('/usuarios/administrativo/clave', 'POST', { nueva: clave });
    const res = await login('administrativo', clave);
    assert.equal(res.status, 200);
    cookies.administrativo = res.headers.get('set-cookie').split(';')[0];
  }
});

test('al cambiar la clave de un chofer se cierra su sesión', async () => {
  await call('/choferes', 'POST', {
    username: 'ruta.soto',
    nombre: 'Ruta Soto',
    password: 'clave-segura-1',
  });
  const ingreso = await login('ruta.soto', 'clave-segura-1');
  assert.equal(ingreso.status, 200);
  const cookie = ingreso.headers.get('set-cookie').split(';')[0];
  await call('/choferes/ruta.soto', 'PATCH', { password: 'otra-clave-larga' });
  assert.equal((await fetch(base + '/state', { headers: { Cookie: cookie } })).status, 401);
  assert.equal((await login('ruta.soto', 'clave-segura-1')).status, 401);
  const hash = (await db.query("SELECT hash FROM usuario_local WHERE username='ruta.soto'")).rows[0]
    .hash;
  assert.equal(claveCoincide(hash, 'otra-clave-larga'), true);
  assert.equal(claveCoincide(hash, 'clave-segura-1'), false);
  const aud = await db.query(
    "SELECT datos::text AS datos FROM auditoria WHERE accion='Editar chofer' AND entidad='ruta.soto'",
  );
  assert.equal(JSON.stringify(aud.rows).includes('otra-clave-larga'), false);
});

test('la revisión manual rechaza WEBPAY y la transferencia no rota de cuenta', async () => {
  const pedido = await newOrder();
  const antes = (await db.query('SELECT COUNT(*)::INT n FROM pago')).rows[0].n;
  const falso = await call(
    '/payments',
    'POST',
    { id_pedido: pedido.id_pedido, medio: 'WEBPAY', monto: 3500, evento: randomUUID() },
    'administrativo',
    409,
  );
  assert.match(falso.error, /Transbank/);
  assert.equal((await db.query('SELECT COUNT(*)::INT n FROM pago')).rows[0].n, antes);

  const insertado = (
    await db.query(
      `INSERT INTO pago(id_pedido,id_medio_pago,monto,numero_comprobante,evento)
       VALUES ($1,(SELECT id_medio_pago FROM medio_pago WHERE codigo='WEBPAY'),3500,'FALSO-WEBPAY',$2)
       RETURNING id_pago`,
      [pedido.id_pedido, randomUUID()],
    )
  ).rows[0];
  await call(
    `/payments/${insertado.id_pago}/validate`,
    'POST',
    { estado: 'CONFIRMADO' },
    'administrativo',
    409,
  );
  await call(
    `/payments/${insertado.id_pago}/validate`,
    'POST',
    { estado: 'RECHAZADO', motivo: 'Intento manual' },
    'administrativo',
    409,
  );
  assert.equal(
    (await db.query('SELECT codigo_estado FROM pago WHERE id_pago=$1', [insertado.id_pago])).rows[0]
      .codigo_estado,
    'PENDIENTE',
  );

  const activa = (await db.query('SELECT * FROM cuenta_bancaria WHERE activa ORDER BY id')).rows[0];
  await db.query('UPDATE cuenta_bancaria SET comprobantes=44 WHERE id=$1', [activa.id]);
  const transferencia = await call(
    '/payments',
    'POST',
    {
      id_pedido: pedido.id_pedido,
      medio: 'TRANSFERENCIA',
      monto: Number(pedido.precio_unitario),
      comprobante: 'TR-' + randomUUID().slice(0, 8),
      evento: randomUUID(),
    },
    'administrativo',
  );
  assert.equal(transferencia.cuenta_id, activa.id);
  await call(
    `/payments/${transferencia.id_pago}/validate`,
    'POST',
    { estado: 'CONFIRMADO' },
    'administrativo',
  );
  const cuentas = (await db.query('SELECT * FROM cuenta_bancaria ORDER BY id')).rows;
  assert.equal(cuentas.find((c) => c.id === activa.id).activa, true);
  assert.equal(cuentas.find((c) => c.id === activa.id).comprobantes, 45);
  assert.equal(
    (
      await db.query(
        "SELECT COUNT(*)::INT n FROM auditoria WHERE accion='Rotación tras 45 comprobantes'",
      )
    ).rows[0].n,
    0,
  );

  await db.query('UPDATE cuenta_bancaria SET activa=FALSE');
  const otro = await newOrder();
  const sinActiva = await call(
    '/payments',
    'POST',
    {
      id_pedido: otro.id_pedido,
      medio: 'TRANSFERENCIA',
      monto: Number(otro.precio_unitario),
      comprobante: 'TR-' + randomUUID().slice(0, 8),
      evento: randomUUID(),
    },
    'administrativo',
  );
  const menor = (await db.query('SELECT MIN(id)::INT n FROM cuenta_bancaria')).rows[0].n;
  assert.equal(sinActiva.cuenta_id, menor);
  await db.query('UPDATE cuenta_bancaria SET activa=TRUE WHERE id=$1', [activa.id]);
});
