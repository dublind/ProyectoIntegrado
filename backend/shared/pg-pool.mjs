import { isTransientDbError } from './pg-retry.mjs';

// Supabase session mode (puerto 5432) cuenta cada cliente del pool contra pool_size
// (en producción, 15). Un proceso con pocos clientes deja lugar al deploy solapado
// y al panel de Supabase. El tope evita abrir más de la cuenta aunque PG_POOL_MAX suba.
const DEFAULT_MAX = 3;
const MAX_CAP = 10;

function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function poolConfig(connectionString, env = process.env) {
  const local = /@(localhost|127\.0\.0\.1|[^@/]*\.railway\.internal)(:\d+)?\//.test(
    connectionString,
  );
  const requested = positiveInt(env.PG_POOL_MAX, DEFAULT_MAX);
  return {
    connectionString,
    // Pocas sesiones: el pooler de Supabase en session mode no multiplexa.
    max: Math.min(requested, MAX_CAP),
    // Suelta el cliente antes de que el pooler lo mate por inactividad.
    idleTimeoutMillis: positiveInt(env.PG_IDLE_MS, 5_000),
    connectionTimeoutMillis: positiveInt(env.PG_CONNECT_TIMEOUT_MS, 10_000),
    // Recicla sesiones largas para no acumularlas en el pooler.
    maxLifetimeSeconds: positiveInt(env.PG_MAX_LIFETIME_S, 300),
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    application_name: 'aguamantra',
    ssl: env.PGSSL === 'disable' || local ? false : { rejectUnauthorized: false },
  };
}

// Un error de socket tiene que destruir el cliente. Si vuelve al pool, la siguiente
// petición (o el aviso del minuto) hereda la conexión muerta.
// La marca va en la función release de ESTE checkout: pg-pool reutiliza el mismo
// objeto cliente y le asigna otro release(). Marcar el objeto dejaba el segundo
// uso tomado para siempre y, con max 3, el pool no se recuperaba.
const handedBack = new WeakSet();

export function releaseClient(client, error) {
  const release = client && client.release;
  if (typeof release !== 'function' || handedBack.has(release)) return;
  handedBack.add(release);
  const broken = Boolean(
    (error && isTransientDbError(error)) || client._ending || client.connection?.stream?.destroyed,
  );
  try {
    release.call(
      client,
      broken ? error || Object.assign(new Error('conexión cerrada'), { code: '08006' }) : undefined,
    );
  } catch {
    // pg-pool lanza si release() se llama dos veces; el cliente ya salió del pool.
  }
}

export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  let broken;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    broken = error;
    await client.query('ROLLBACK').catch((rollbackError) => {
      broken = rollbackError;
    });
    throw error;
  } finally {
    releaseClient(client, broken);
  }
}

// El candado de arranque tiene que vivir en la misma transacción: en el pooler
// transaccional (puerto 6543) un pg_advisory_lock suelto cae en otro backend.
// fn recibe ese cliente. Si volviera a pedir uno al pool, con max 3 basta que
// dos pedidos estén en curso para que el trabajo del candado espere hasta el
// timeout y deje todas las peticiones en 'timeout exceeded when trying to connect'.
export function withAdvisoryLock(pool, fn) {
  return withTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(424242)');
    return fn(client);
  });
}

// El pool emite 'error' cuando Supabase cierra un cliente ocioso. Sin oyente,
// Node termina el proceso. El pool ya saca a ese cliente; aquí solo se registra.
export function watchPool(pool, log = (message) => console.error(message)) {
  pool.on('error', (error) => {
    log(`PostgreSQL: ${error?.message || error}`);
  });
  return pool;
}
