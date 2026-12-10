import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../db.mjs';
import { createServer } from '../server.mjs';

let db, server, base;
const cookies = {};
const clave = 'Prueba-local-2026';

before(async () => {
  db = await openDatabase({ memory: true, password: clave });
  server = createServer(db);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
  for (const name of ['ignacio', 'administrativo', 'chofer']) {
    cookies[name] = await entrar(name);
  }
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

async function entrar(username, password = clave) {
  const res = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(res.status, 200, username);
  return res.headers.get('set-cookie').split(';')[0];
}

async function call(path, method = 'GET', body, username = 'ignacio', expected = 200) {
  const headers = { 'Content-Type': 'application/json' };
  if (username) headers.Cookie = cookies[username] ?? '';
  const res = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  assert.equal(res.status, expected, JSON.stringify(data));
  return data;
}

const telefono = () => '569' + String(Math.floor(Math.random() * 90000000) + 10000000);

async function status(path, method, username) {
  const headers = { 'Content-Type': 'application/json' };
  if (username) headers.Cookie = cookies[username] ?? '';
  const res = await fetch(base + path, { method, headers });
  return res.status;
}

// La vista /sistema llama a la misma API del panel. El chofer no entra a esas rutas.
// Ventas sí, porque el panel de todos los días usa las mismas. La baja de stock sigue siendo del dueño.
test('El chofer no opera las rutas de la vista técnica; ventas y el dueño sí', async () => {
  for (const path of ['/clients', '/export/orders']) {
    assert.equal(await status(path, 'GET', 'chofer'), 403, path);
    assert.equal(await status(path, 'GET', ''), 401, path);
    assert.equal(await status(path, 'GET', 'administrativo'), 200, path);
    assert.equal(await status(path, 'GET', 'ignacio'), 200, path);
  }
  for (const path of ['/orders', '/payments', '/vehicles']) {
    assert.equal(await status(path, 'POST', 'chofer'), 403, path);
    assert.equal(await status(path, 'POST', ''), 401, path);
  }
  assert.equal(await status('/export/movements', 'GET', 'chofer'), 403);
  assert.equal(await status('/export/movements', 'GET', 'administrativo'), 403);
  assert.equal(await status('/export/movements', 'GET', 'ignacio'), 200);
  await call(
    '/inventory/0/writeoff',
    'POST',
    { cantidad: 1, revisado: true, eliminado: true, motivo: 'prueba', evento: randomUUID() },
    'chofer',
    403,
  );
  await call(
    '/inventory/0/writeoff',
    'POST',
    { cantidad: 1, revisado: true, eliminado: true, motivo: 'prueba', evento: randomUUID() },
    'administrativo',
    403,
  );
});

test('El dueño autoriza un pedido con envases no devueltos y ve la nota', async () => {
  const cliente = await call('/clients', 'POST', {
    nombre: 'Cliente nota ' + randomUUID().slice(0, 8),
    telefono: telefono(),
  });
  const direccion = await call('/addresses', 'POST', {
    id_cliente: cliente.id_cliente,
    calle: 'Av. Providencia',
    numero: '1200',
    comuna: 'Providencia',
  });
  await db.query('UPDATE cliente SET nota_no_retornados = $2 WHERE id_cliente = $1', [
    cliente.id_cliente,
    'Debe 2 envases desde marzo',
  ]);
  const pedido = await call('/orders', 'POST', {
    id_cliente: cliente.id_cliente,
    id_direccion: direccion.id_direccion,
    cantidad: 1,
  });
  assert.equal(pedido.autorizacion, 'PENDIENTE');

  await call(
    `/orders/${pedido.id_pedido}/authorize`,
    'POST',
    { decision: 'SIN_RETORNO', motivo: 'El chofer no autoriza' },
    'chofer',
    403,
  );
  await call(
    `/orders/${pedido.id_pedido}/authorize`,
    'POST',
    { decision: 'SIN_RETORNO', motivo: 'El dueño coordina por WhatsApp' },
    'ignacio',
  );

  const dueno = await call('/state', 'GET', undefined, 'ignacio');
  const ficha = dueno.clientes.find((c) => c.id_cliente === cliente.id_cliente);
  const fila = dueno.pedidos.find((p) => p.id_pedido === pedido.id_pedido);
  assert.match(ficha.nota_no_retornados, /Debe 2 envases/);
  assert.match(fila.observacion_autorizacion, /dueño coordina/);

  const ventas = await call('/state', 'GET', undefined, 'administrativo');
  assert.match(
    ventas.clientes.find((c) => c.id_cliente === cliente.id_cliente).nota_no_retornados,
    /Debe 2 envases/,
  );

  const otro = await call('/clients', 'POST', {
    nombre: 'Cliente ventas ' + randomUUID().slice(0, 8),
    telefono: telefono(),
  });
  await db.query("UPDATE cliente SET nota_no_retornados = 'Nota de ventas' WHERE id_cliente = $1", [
    otro.id_cliente,
  ]);
  const dir2 = await call('/addresses', 'POST', {
    id_cliente: otro.id_cliente,
    calle: 'Av. Irarrázaval',
    numero: '40',
    comuna: 'Ñuñoa',
  });
  const pedidoVentas = await call('/orders', 'POST', {
    id_cliente: otro.id_cliente,
    id_direccion: dir2.id_direccion,
    cantidad: 1,
  });
  await call(
    `/orders/${pedidoVentas.id_pedido}/authorize`,
    'POST',
    { decision: 'CON_RETORNO', motivo: 'Ventas autoriza con retorno' },
    'administrativo',
  );

  const chofer = await call('/state', 'GET', undefined, 'chofer');
  assert.deepEqual(chofer.clientes, []);
  assert.deepEqual(chofer.pedidos, []);
});

test('Desactivar a cualquier perfil invalida la cookie en la siguiente llamada', async () => {
  for (const nombre of ['ignacio', 'administrativo', 'chofer']) {
    const cookie = await entrar(nombre);
    await db.query('UPDATE usuario_local SET activo = FALSE WHERE username = $1', [nombre]);
    const cortada = await fetch(base + '/state', { headers: { Cookie: cookie } });
    assert.equal(cortada.status, 401, nombre);
    await db.query('UPDATE usuario_local SET activo = TRUE WHERE username = $1', [nombre]);
    const vieja = await fetch(base + '/auth/me', { headers: { Cookie: cookie } });
    assert.equal(vieja.status, 401, nombre + ' sesión borrada');
    cookies[nombre] = await entrar(nombre);
    assert.equal((await call('/auth/me', 'GET', undefined, nombre)).username, nombre);
  }
});
