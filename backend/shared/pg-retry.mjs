// Cortes del pooler de Supabase (session mode): la consulta no llegó a confirmarse
// y se puede repetir. Un fallo de WhatsApp o una regla de negocio no entra aquí.
const PG_CODES = new Set([
  '57P01', // admin_shutdown: terminating connection due to administrator command
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '53300', // too_many_connections
  '53400', // configuration_limit_exceeded
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ENETUNREACH',
  'EAI_AGAIN',
]);

const TRANSIENT_MESSAGE =
  /terminating connection due to administrator command|db_connection_closed_in_auth|EMAXCONNSESSION|max clients reached in session mode|Connection terminated|connection terminated unexpectedly|Client has encountered a connection error|sorry, too many clients|remaining connection slots|server closed the connection unexpectedly|timeout exceeded when trying to connect|Connection terminated due to connection timeout|the database system is (?:starting up|shutting down)|cannot connect now|Connection refused|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE/i;

export function isTransientDbError(error) {
  if (!error) return false;
  if (PG_CODES.has(String(error.code ?? ''))) return true;
  return TRANSIENT_MESSAGE.test(String(error.message ?? ''));
}

// El pooler en session mode rechaza clientes nuevos cuando llega a pool_size.
// Reintentar al instante solo empeora el cupo.
export function isPoolSaturated(error) {
  return /EMAXCONNSESSION|max clients reached in session mode|too many clients|remaining connection slots|53300/i.test(
    `${error?.code ?? ''} ${error?.message ?? ''}`,
  );
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Repite fn si la base cortó la conexión. `delays` son las esperas entre intentos
 * (3 valores = 4 intentos). No reintenta errores de negocio.
 */
export async function retryTransient(fn, options = {}) {
  const delays = options.delays ?? [250, 1000, 2500];
  const sleep = options.sleep ?? wait;
  let last;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      if (!isTransientDbError(error) || attempt === delays.length) throw error;
      const pause = isPoolSaturated(error) ? Math.max(delays[attempt], 2000) : delays[attempt];
      options.onRetry?.(error, attempt + 1, pause);
      await sleep(pause);
    }
  }
  throw last;
}
