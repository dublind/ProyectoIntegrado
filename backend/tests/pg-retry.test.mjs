import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { constraintMessage } from '../shared/errors.mjs';
import {
  poolConfig,
  releaseClient,
  watchPool,
  withAdvisoryLock,
  withTransaction,
} from '../shared/pg-pool.mjs';
import { isTransientDbError, retryTransient } from '../shared/pg-retry.mjs';
import { dispatchNotifications } from '../services/notifications.mjs';

const fast = { delays: [0, 0], sleep: async () => {}, onRetry() {} };

function dbError(message, code) {
  return Object.assign(new Error(message), code ? { code } : {});
}

test('reconoce los cortes vistos en producción y no un fallo de WhatsApp', () => {
  assert.equal(
    isTransientDbError(dbError('terminating connection due to administrator command', '57P01')),
    true,
  );
  assert.equal(
    isTransientDbError(
      dbError('Failed to connect to database: {:error, :db_connection_closed_in_auth}'),
    ),
    true,
  );
  assert.equal(
    isTransientDbError(
      dbError(
        '(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15',
      ),
    ),
    true,
  );
  assert.equal(isTransientDbError(new Error('WhatsApp respondió 500')), false);
  assert.equal(isTransientDbError(new Error('Cupo lleno')), false);
});

test('reintenta un corte y se detiene en un error de negocio', async () => {
  let calls = 0;
  const waits = [];
  const value = await retryTransient(
    async () => {
      calls++;
      if (calls < 3) throw dbError('terminating connection due to administrator command', '57P01');
      return 'ok';
    },
    { delays: [10, 20, 40], sleep: async (ms) => waits.push(ms), onRetry() {} },
  );
  assert.equal(value, 'ok');
  assert.deepEqual(waits, [10, 20]);

  let business = 0;
  await assert.rejects(
    () =>
      retryTransient(async () => {
        business++;
        throw new Error('Cupo lleno');
      }, fast),
    /Cupo lleno/,
  );
  assert.equal(business, 1);
});

test('EMAXCONNSESSION espera al menos 2 segundos para no saturar el pooler', async () => {
  const waits = [];
  await assert.rejects(() =>
    retryTransient(
      async () => {
        throw dbError(
          '(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15',
        );
      },
      { delays: [100], sleep: async (ms) => waits.push(ms) },
    ),
  );
  assert.deepEqual(waits, [2000]);
});

test('el job de avisos reintenta el corte y no lo cuenta como fallo de WhatsApp', async () => {
  let selects = 0;
  const sent = [];
  const updates = [];
  const db = {
    async query(sql, params) {
      if (sql.includes('SELECT')) {
        selects++;
        if (selects === 1) {
          throw dbError('terminating connection due to administrator command', '57P01');
        }
        return { rows: [{ id: 4, intentos: 1, destino: '569111', mensaje: 'hola' }] };
      }
      updates.push(params);
      return { rows: [] };
    },
  };
  const result = await dispatchNotifications(db, async (n) => sent.push(n.id), { retry: fast });
  assert.equal(result.enviados, 1);
  assert.equal(result.reintentos, 0);
  assert.deepEqual(sent, [4]);
  assert.equal(selects, 2);
  assert.deepEqual(updates, [[4]]);
});

test('si la conexión cae al anotar un fallo de WhatsApp, reintenta el update y suma un intento', async () => {
  let updates = 0;
  const seen = [];
  const db = {
    async query(sql, params) {
      if (sql.includes('SELECT')) return { rows: [{ id: 7, intentos: 2 }] };
      updates++;
      seen.push(params);
      if (updates === 1) {
        throw dbError('Failed to connect to database: {:error, :db_connection_closed_in_auth}');
      }
      return { rows: [] };
    },
  };
  const result = await dispatchNotifications(
    db,
    async () => {
      throw new Error('WhatsApp respondió 500');
    },
    { retry: fast },
  );
  assert.equal(result.reintentos, 1);
  assert.equal(result.fallidos, 0);
  assert.equal(seen.at(-1)[0], 3);
  assert.equal(seen.at(-1)[1], 'pendiente');
  assert.match(seen.at(-1)[2], /WhatsApp respondió 500/);
});

test('agotados los reintentos, el job falla sin marcar el aviso como fallido', async () => {
  let sent = 0;
  const db = {
    async query() {
      throw dbError('terminating connection due to administrator command', '57P01');
    },
  };
  await assert.rejects(
    () =>
      dispatchNotifications(
        db,
        async () => {
          sent++;
        },
        { retry: fast },
      ),
    /administrator command/,
  );
  assert.equal(sent, 0);
});

function fakeClient(fail = {}) {
  const queries = [];
  let released;
  const client = {
    queries,
    get released() {
      return released;
    },
    async query(sql) {
      queries.push(sql);
      if (fail[sql]) throw fail[sql];
      return { rows: [] };
    },
    release(error) {
      released = error === undefined ? null : error;
    },
  };
  return client;
}

test('una transacción rota no devuelve el cliente al pool; una de negocio sí', async () => {
  const business = fakeClient({
    WORK: Object.assign(new Error('Hay paradas por resolver'), { status: 409 }),
  });
  await assert.rejects(() =>
    withTransaction({ connect: async () => business }, (c) => c.query('WORK')),
  );
  assert.deepEqual(business.queries, ['BEGIN', 'WORK', 'ROLLBACK']);
  assert.equal(business.released, null);

  const dropped = dbError('terminating connection due to administrator command', '57P01');
  const rollback = dbError('Connection terminated', '08006');
  const broken = fakeClient({ WORK: dropped, ROLLBACK: rollback });
  await assert.rejects(() =>
    withTransaction({ connect: async () => broken }, (c) => c.query('WORK')),
  );
  assert.equal(broken.released, rollback);

  releaseClient(broken);
  assert.equal(broken.released, rollback);
});

test('el candado de arranque es de transacción y libera el cliente', async () => {
  const client = fakeClient();
  let ran = false;
  await withAdvisoryLock({ connect: async () => client }, async () => {
    ran = true;
  });
  assert.equal(ran, true);
  assert.equal(client.queries[0], 'BEGIN');
  assert.ok(client.queries.includes('SELECT pg_advisory_xact_lock(424242)'));
  assert.equal(client.queries.at(-1), 'COMMIT');
  assert.equal(client.released, null);
});

test('el pool avisa y no revienta cuando Supabase cierra un cliente ocioso', () => {
  const pool = new EventEmitter();
  const logs = [];
  watchPool(pool, (message) => logs.push(message));
  pool.emit('error', dbError('terminating connection due to administrator command', '57P01'));
  assert.match(logs[0], /PostgreSQL: terminating connection due to administrator command/);
});

test('el pool cabe en el session pooler y suelta los ociosos', () => {
  const remote = poolConfig(
    'postgresql://u:p@aws-1-us-east-1.pooler.supabase.com:5432/postgres',
    {},
  );
  assert.equal(remote.max, 3);
  assert.equal(remote.idleTimeoutMillis, 5000);
  assert.equal(remote.connectionTimeoutMillis, 10000);
  assert.equal(remote.maxLifetimeSeconds, 300);
  assert.equal(remote.keepAlive, true);
  assert.equal(remote.application_name, 'aguamantra');
  assert.deepEqual(remote.ssl, { rejectUnauthorized: false });

  const capped = poolConfig('postgresql://u:p@aws-1-us-east-1.pooler.supabase.com:6543/postgres', {
    PG_POOL_MAX: '40',
    PG_IDLE_MS: '8000',
  });
  assert.equal(capped.max, 10);
  assert.equal(capped.idleTimeoutMillis, 8000);

  const local = poolConfig('postgresql://u:p@127.0.0.1:5432/postgres', {});
  assert.equal(local.ssl, false);
  const internal = poolConfig('postgresql://u:p@postgres.railway.internal:5432/railway', {
    PGSSL: 'disable',
  });
  assert.equal(internal.ssl, false);
});

test('un 409 de restricción explica el choque en español', () => {
  assert.match(
    constraintMessage({ code: '23505', constraint: 'parada_turno_id_pedido_id_key' }),
    /ya está en la ruta/,
  );
  assert.match(
    constraintMessage({ code: '23505', constraint: 'turno_vehiculo_fecha' }),
    /ya tiene un turno ese día/,
  );
  assert.match(
    constraintMessage({ code: '23505', constraint: 'movimiento_inventario_evento_key' }),
    /ya quedó registrada/,
  );
  assert.match(constraintMessage({ code: '23503', constraint: 'otra' }), /Recarga la pantalla/);
  assert.match(constraintMessage({ code: '23514' }), /regla del sistema/);
});
