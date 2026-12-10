// Bidón de 10 L como segundo formato (docs/levantamiento-bidon-10l.md, criterios de aceptación).
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../db.mjs';
import { createServer } from '../server.mjs';

let db, server, base, baseline, b20, b10;
const cookies = {};
before(async () => {
  db = await openDatabase({ memory: true, password: 'Prueba-local-2026' });
  server = createServer(db);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
  for (const name of ['ignacio', 'administrativo', 'chofer']) {
    const res = await fetch(base + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: name, password: 'Prueba-local-2026' }),
    });
    cookies[name] = res.headers.get('set-cookie').split(';')[0];
  }
  const products = await call('/products');
  b20 = products.find((p) => p.codigo === 'BIDON');
  b10 = products.find((p) => p.codigo === 'BIDON_10');
  for (const p of [b20, b10]) {
    await call(
      '/inventory/0/initial',
      'POST',
      {
        cantidad: 100,
        motivo: 'Stock de prueba',
        evento: randomUUID(),
        id_producto: p.id_producto,
      },
      'ignacio',
    );
  }
  baseline = (await call('/state')).inconsistencias.length;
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
const value = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.n;
const phone = () => '569' + String(Math.floor(Math.random() * 90000000) + 10000000);
let dayOffset = 40;
const nextDay = async () => value(`SELECT (CURRENT_DATE + ${dayOffset++})::TEXT AS n`);

async function newOrder(cantidad, product, extra = {}) {
  const c = await call('/clients', 'POST', {
    nombre: 'Cliente ' + randomUUID().slice(0, 8),
    telefono: phone(),
  });
  const d = await call('/addresses', 'POST', {
    id_cliente: c.id_cliente,
    calle: 'Av. Formato ' + randomUUID().slice(0, 4),
    numero: '10',
    comuna: 'Ñuñoa',
    latitud: -33.45,
    longitud: -70.6,
  });
  return call('/orders', 'POST', {
    id_cliente: c.id_cliente,
    id_direccion: d.id_direccion,
    cantidad,
    ...(product ? { id_producto: product.id_producto } : {}),
    ...extra,
  });
}
async function pay(p) {
  const payment = await call('/payments', 'POST', {
    id_pedido: p.id_pedido,
    medio: 'TRANSFERENCIA',
    monto: p.cantidad * Number(p.precio_unitario) + Number(p.recargo ?? 0),
    comprobante: 'COMP-' + randomUUID().slice(0, 8),
    evento: randomUUID(),
  });
  await call(`/payments/${payment.id_pago}/validate`, 'POST', { estado: 'CONFIRMADO' });
}
const vehicle = (capacidad) =>
  call('/vehicles', 'POST', {
    patente: 'FM-' + randomUUID().slice(0, 6),
    modelo: 'Furgón formatos',
    capacidad,
  });
const stock = async (id) =>
  (await call('/state')).stockFormatos.find((s) => s.id_producto === id.id_producto);

test('CA 1-2: el pedido guarda formato y precio del catálogo aunque el navegador envíe otro', async () => {
  const p = await newOrder(3, b10, { precio_unitario: 1, tipo_producto: 'Otro' });
  assert.equal(p.id_producto, b10.id_producto);
  assert.equal(Number(p.precio_unitario), Number(b10.precio));
  assert.equal(p.tipo_producto, 'Bidón 10 L');
  const detail = await call(`/orders/${p.id_pedido}`);
  assert.equal(detail.litros, 10);
});

test('CA 7: sin formato el pedido es de 20 L (clientes y datos anteriores)', async () => {
  const p = await newOrder(2);
  assert.equal(p.id_producto, b20.id_producto);
  assert.equal(Number(p.precio_unitario), 3500);
});

test('Solo el administrador cambia precio y cupos; un formato inactivo no se vende', async () => {
  await call(`/products/${b10.id_producto}`, 'PATCH', { precio: 2500 }, 'administrativo', 403);
  const updated = await call(`/products/${b10.id_producto}`, 'PATCH', { precio: 2500 }, 'ignacio');
  assert.equal(Number(updated.precio), 2500);
  const p = await newOrder(1, b10);
  assert.equal(Number(p.precio_unitario), 2500);

  await call(`/products/${b10.id_producto}`, 'PATCH', { activo: false }, 'ignacio');
  const err = await call(
    '/orders',
    'POST',
    {
      id_cliente: p.id_cliente,
      id_direccion: p.id_direccion_entrega,
      cantidad: 1,
      id_producto: b10.id_producto,
    },
    'administrativo',
    409,
  );
  assert.match(err.error, /no está a la venta/);
  await call(`/products/${b20.id_producto}`, 'PATCH', { activo: false }, 'ignacio', 409);
  await call(
    `/products/${b10.id_producto}`,
    'PATCH',
    { activo: true, precio: Number(b10.precio) },
    'ignacio',
  );
});

test('CA 5: un furgón de 20 cupos lleva 40 bidones de 10 L y rechaza uno más', async () => {
  const fecha = await nextDay();
  const v = await vehicle(20);
  const big = await newOrder(39, b10);
  const one = await newOrder(1, b10);
  const extra = await newOrder(1, b10);
  for (const p of [big, one, extra]) await pay(p);
  await call(`/orders/${big.id_pedido}/plan`, 'POST', { vehiculo_id: v.id, fecha });
  await call(`/orders/${one.id_pedido}/plan`, 'POST', { vehiculo_id: v.id, fecha });
  const err = await call(
    `/orders/${extra.id_pedido}/plan`,
    'POST',
    { vehiculo_id: v.id, fecha },
    'administrativo',
    409,
  );
  assert.match(err.error, /20\/20 cupos/);
  // Un bidón de 20 L tampoco cabe; la capacidad no puede bajar de lo planificado
  await call(
    `/vehicles/${v.id}`,
    'PATCH',
    { patente: v.patente, modelo: v.modelo, capacidad: 19 },
    'administrativo',
    409,
  );
});

test('CA 4 y 6: carga, entrega, vacíos y cierre mueven solo el stock de su formato', async () => {
  const fecha = await nextDay();
  const v = await vehicle(20);
  const before10 = await stock(b10);
  const before20 = await stock(b20);
  const p10 = await newOrder(4, b10);
  const p20 = await newOrder(2, b20);
  await pay(p10);
  await pay(p20);
  const { turno } = await call(`/orders/${p10.id_pedido}/plan`, 'POST', {
    vehiculo_id: v.id,
    fecha,
  });
  await call(`/orders/${p20.id_pedido}/plan`, 'POST', { vehiculo_id: v.id, fecha });
  await call(`/turns/${turno}/start`, 'POST', {}, 'chofer');

  let s10 = await stock(b10);
  assert.equal(s10.llenosBodega, before10.llenosBodega - 4);
  assert.equal(s10.transitoLlenos, 4);
  assert.equal((await stock(b20)).llenosBodega, before20.llenosBodega - 2);
  const t = (await call('/state')).turnos.find((x) => x.id === turno);
  assert.equal(Number(t.cupos_a_bordo), 4 * 0.5 + 2);

  const stops = (await call('/state', 'GET', undefined, 'chofer')).paradasTurnos;
  const stop10 = stops.find((s) => s.pedido_id === p10.id_pedido);
  assert.equal(stop10.litros, 10);
  await call(
    `/stops/${stop10.id}/deliver`,
    'POST',
    { entregados: 4, vacios: 3, evento: randomUUID() },
    'chofer',
  );
  const stop20 = stops.find((s) => s.pedido_id === p20.id_pedido);
  await call(
    `/stops/${stop20.id}/deliver`,
    'POST',
    { entregados: 2, vacios: 2, evento: randomUUID() },
    'chofer',
  );
  await call(`/turns/${turno}/close`, 'POST', {}, 'chofer');

  s10 = await stock(b10);
  assert.equal(s10.vaciosBodega, before10.vaciosBodega + 3, 'los vacíos de 10 L vuelven como 10 L');
  assert.equal((await stock(b20)).vaciosBodega, before20.vaciosBodega + 2);
  assert.equal(s10.transitoLlenos + s10.transitoVacios, 0);

  // El envase de 10 L pendiente se retira como 10 L
  const pending = (await call('/state')).retornos.find((r) => r.pedido_id === p10.id_pedido);
  assert.equal(pending.cantidad, 1);
  assert.equal((await call('/state')).inconsistencias.length, baseline);
});

test('Sin llenos de 10 L la salida se bloquea aunque sobren de 20 L', async () => {
  const fecha = await nextDay();
  const v = await vehicle(500);
  const available = (await stock(b10)).llenosBodega;
  const p = await newOrder(Math.min(available + 1, 1000), b10);
  await pay(p);
  const { turno } = await call(`/orders/${p.id_pedido}/plan`, 'POST', { vehiculo_id: v.id, fecha });
  const err = await call(`/turns/${turno}/start`, 'POST', {}, 'chofer', 409);
  assert.match(err.error, /Faltan llenos de 10 L/);
  await call(`/orders/${p.id_pedido}/unplan`, 'POST', {});
});

test('Embotellación por formato', async () => {
  const before = await stock(b10);
  await call(
    '/inventory/0/fill',
    'POST',
    { cantidad: 2, evento: randomUUID(), id_producto: b10.id_producto },
    'ignacio',
  );
  const after = await stock(b10);
  assert.equal(after.llenosBodega, before.llenosBodega + 2);
  assert.equal(after.vaciosBodega, before.vaciosBodega - 2);
});
