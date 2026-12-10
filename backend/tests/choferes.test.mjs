import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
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
    const res = await fetch(base + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: name, password: clave }),
    });
    cookies[name] = res.headers.get('set-cookie').split(';')[0];
  }
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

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

async function login(username, password) {
  return fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

describe('Choferes', { concurrency: false }, () => {
  test('Solo el administrador lista, crea, edita y reactiva choferes', async () => {
    for (const quien of ['administrativo', 'chofer']) {
      await call('/choferes', 'GET', undefined, quien, 403);
      await call(
        '/choferes',
        'POST',
        { username: 'pedro', nombre: 'Pedro Soto', password: 'clave-segura-1' },
        quien,
        403,
      );
    }
    await call('/choferes', 'GET', undefined, '', 401);

    const creado = await call('/choferes', 'POST', {
      username: 'Pedro.Soto',
      nombre: 'Pedro Soto',
      password: 'clave-segura-1',
    });
    assert.equal(creado.username, 'pedro.soto');
    assert.equal(creado.rol, 'chofer');
    assert.equal(creado.activo, true);
    assert.equal(creado.hash, undefined);

    const ingreso = await login('pedro.soto', 'clave-segura-1');
    assert.equal(ingreso.status, 200);
    const cookie = ingreso.headers.get('set-cookie').split(';')[0];

    await call(
      '/choferes/pedro.soto',
      'PATCH',
      { nombre: 'Pedro Soto Ríos' },
      'administrativo',
      403,
    );
    await call('/choferes/pedro.soto', 'PATCH', { nombre: 'Otro' }, 'chofer', 403);
    const editado = await call('/choferes/pedro.soto', 'PATCH', { nombre: 'Pedro Soto Ríos' });
    assert.equal(editado.nombre, 'Pedro Soto Ríos');

    await call('/choferes/pedro.soto', 'PATCH', { password: 'corta' }, 'ignacio', 400);
    await call('/choferes/pedro.soto', 'PATCH', { password: 'otra-clave-larga' });
    assert.equal((await login('pedro.soto', 'clave-segura-1')).status, 401);
    assert.equal((await login('pedro.soto', 'otra-clave-larga')).status, 200);

    await call('/choferes/pedro.soto/desactivar', 'POST', {}, 'administrativo', 403);
    await call('/choferes/pedro.soto/desactivar', 'POST', {}, 'chofer', 403);
    await call('/choferes/pedro.soto/desactivar', 'POST', {}, '', 401);
    const baja = await call('/choferes/pedro.soto/desactivar', 'POST', {});
    assert.equal(baja.activo, false);

    assert.equal((await login('pedro.soto', 'otra-clave-larga')).status, 401);
    const sigue = await fetch(base + '/state', { headers: { Cookie: cookie } });
    assert.equal(sigue.status, 401);

    await call('/choferes/pedro.soto/activar', 'POST', {}, 'administrativo', 403);
    const alta = await call('/choferes/pedro.soto/activar', 'POST', {});
    assert.equal(alta.activo, true);
    assert.equal((await login('pedro.soto', 'otra-clave-larga')).status, 200);

    await call('/choferes/ignacio/desactivar', 'POST', {}, 'ignacio', 404);
    await call(
      '/choferes',
      'POST',
      { username: 'pedro.soto', nombre: 'Repetido', password: 'clave-segura-1' },
      'ignacio',
      409,
    );

    const lista = await call('/choferes');
    assert.ok(lista.some((c) => c.username === 'pedro.soto' && c.activo === true));
    assert.ok(lista.every((c) => c.rol === 'chofer' && c.hash === undefined));
  });

  test('No se desactiva a un chofer con una ruta en curso', async () => {
    await db.query(
      "INSERT INTO turno(fecha, nombre, chofer, estado) VALUES (CURRENT_DATE + 30, 'Ruta viva', 'pedro.soto', 'en_ruta')",
    );
    const bloqueado = await call('/choferes/pedro.soto/desactivar', 'POST', {}, 'ignacio', 409);
    assert.match(bloqueado.error, /ruta en curso/);
    await db.query("DELETE FROM turno WHERE chofer = 'pedro.soto' AND estado = 'en_ruta'");
  });
});
