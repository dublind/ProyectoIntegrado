import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, root } from './db.mjs';
import { execute, ApiError, fail } from './service.mjs';
import { constraintMessage } from './shared/errors.mjs';
import {
  cambiarClavePropia,
  claveCoincide,
  listarVentas,
  restablecerClaveVentas,
} from './services/claves.mjs';
import { createDispatchLoop, dispatchNotifications } from './services/notifications.mjs';
import { receiveMessages, verifySignature, verifySubscription } from './services/whatsapp.mjs';
import {
  completeReturn,
  integrationClient,
  openPaymentLink,
  publicBaseUrl,
} from './services/webpay.mjs';
// options.sender reemplaza el canal de WhatsApp (pruebas); sin él se usan las variables de entorno
export function createServer(db, options = {}) {
  const sessions = new Map(),
    attempts = new Map();
  // Canal en vivo (Server-Sent Events): cada cambio confirmado avisa a los navegadores conectados
  // para que vuelvan a leer el estado al instante (rutas de hoy y de la semana, app del chofer)
  const listeners = new Set();
  // Cierra las sesiones en memoria de una cuenta. `excepto` sigue válida (quien acaba de cambiar su clave).
  const cerrarSesiones = (username, excepto) => {
    for (const [key, value] of sessions) {
      if (value.user.username !== username || key === excepto) continue;
      sessions.delete(key);
      for (const listener of listeners) {
        if (listener.token !== key) continue;
        try {
          listener.res.end();
        } catch {
          /* el canal ya estaba cerrado */
        }
      }
    }
  };
  const broadcast = (recurso) => {
    const message = `event: cambio\ndata: ${JSON.stringify({ recurso, en: Date.now() })}\n\n`;
    for (const listener of listeners) listener.res.write(message);
  };
  const heartbeat = setInterval(() => {
    for (const listener of listeners) listener.res.write(': latido\n\n');
  }, 25000);
  heartbeat.unref();
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? Number(v) : v)));
    };
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
      const method = req.method;
      if (url.pathname === '/api/health') {
        const pool = typeof db.poolStats === 'function' ? db.poolStats() : undefined;
        return send(200, {
          ok: true,
          mode: db.mode ?? 'PostgreSQL local',
          version: 1,
          ...(pool ? { pool } : {}),
        });
      }
      const webpayPage = /^\/pago\/([a-f0-9]{64})$/.exec(url.pathname);
      const webpayReturn = url.pathname === '/api/payments/webpay/retorno';
      if (
        (method === 'GET' && webpayPage) ||
        (webpayReturn && (method === 'GET' || method === 'POST'))
      ) {
        const sendHtml = (status, html) => {
          res.writeHead(status, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          res.end(html);
        };
        try {
          const client = options.webpay ?? integrationClient();
          const base = publicBaseUrl(process.env, req);
          let outcome;
          if (webpayPage) {
            outcome = await openPaymentLink(db, client, webpayPage[1], { publicBase: base });
          } else {
            let raw = '';
            if (method !== 'GET') {
              for await (const chunk of req) {
                raw += chunk;
                fail(raw.length > 65536, 'Solicitud demasiado grande', 413);
              }
            }
            const params = { ...Object.fromEntries(url.searchParams) };
            if (raw) {
              const type = String(req.headers['content-type'] ?? '');
              if (type.includes('application/json')) {
                try {
                  Object.assign(params, JSON.parse(raw));
                } catch {
                  throw new ApiError(400, 'JSON inválido');
                }
              } else {
                Object.assign(params, Object.fromEntries(new URLSearchParams(raw)));
              }
            }
            outcome = await completeReturn(db, client, params);
          }
          if (outcome.changed) broadcast('payments');
          return sendHtml(outcome.status, outcome.html);
        } catch (error) {
          const status = error instanceof ApiError ? error.status : 500;
          const message =
            error instanceof ApiError
              ? error.message
              : 'No se pudo completar el pago con Webpay. Intenta de nuevo en un momento.';
          if (!(error instanceof ApiError)) console.error('Webpay:', error.message);
          return sendHtml(
            status,
            `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><title>Pago</title><body><main><h1>No se pudo completar el pago</h1><p>${message.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])}</p></main></body></html>`,
          );
        }
      }
      if (!url.pathname.startsWith('/api/')) {
        const pathname = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const base = path.resolve(root, 'frontend/dist');
        let file = path.resolve(base, pathname);
        fail(
          !file.startsWith(base + path.sep) && file !== path.join(base, 'index.html'),
          'Ruta inválida',
          404,
        );
        let data;
        try {
          data = await readFile(file);
        } catch {
          file = path.join(base, 'index.html');
          data = await readFile(file);
        }
        const mime = {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.css': 'text/css',
          '.svg': 'image/svg+xml',
          '.png': 'image/png',
          '.webmanifest': 'application/manifest+json',
        };
        res.writeHead(200, {
          'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream',
        });
        return res.end(data);
      }
      if (method !== 'GET') {
        const origin = req.headers.origin;
        // Mismo origen que el servidor publicado (Railway) o el entorno de desarrollo local
        const sameHost = (() => {
          try {
            return new URL(origin).host === req.headers.host;
          } catch {
            return false;
          }
        })();
        fail(
          origin &&
            !sameHost &&
            ![
              'http://127.0.0.1:5173',
              'http://localhost:5173',
              'http://127.0.0.1:8787',
              'http://localhost:8787',
              ...(process.env.ALLOWED_ORIGINS?.split(',').map((o) => o.trim()) ?? []),
            ].includes(origin),
          'Origen no autorizado',
          403,
        );
        fail(req.headers['sec-fetch-site'] === 'cross-site', 'Solicitud de otro sitio', 403);
      }
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        fail(raw.length > 65536, 'Solicitud demasiado grande', 413);
      }
      let body = {};
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          throw new ApiError(400, 'JSON inválido');
        }
      }
      // Webhook de WhatsApp (Meta): no usa sesión, se valida con token y firma
      if (url.pathname === '/api/whatsapp/webhook') {
        if (method === 'GET') {
          const challenge = verifySubscription(url.searchParams, process.env.WHATSAPP_VERIFY_TOKEN);
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end(challenge);
        }
        fail(method !== 'POST', 'Método no permitido', 405);
        verifySignature(
          raw,
          req.headers['x-hub-signature-256'],
          process.env.WHATSAPP_APP_SECRET,
          req.socket.remoteAddress,
        );
        const received = await db.transaction((tx) => receiveMessages(tx, body));
        broadcast('requests');
        return send(200, received);
      }
      if (url.pathname === '/api/auth/login') {
        fail(method !== 'POST', 'Método no permitido', 405);
        // Detrás del proxy de Railway la IP real llega en X-Forwarded-For
        const key =
          (process.env.TRUST_PROXY && req.headers['x-forwarded-for']?.split(',')[0].trim()) ||
          req.socket.remoteAddress;
        const now = Date.now();
        let attempt = attempts.get(key);
        if (!attempt || now - attempt.start > 60000) attempt = { start: now, count: 0 };
        attempt.count++;
        attempts.set(key, attempt);
        fail(attempt.count > 20, 'Espera un minuto antes de volver a intentar', 429);
        const user = (
          await db.query('SELECT * FROM usuario_local WHERE username=$1 AND activo', [
            String(body.username ?? ''),
          ])
        ).rows[0];
        fail(
          !user || !claveCoincide(user.hash, body.password),
          'Usuario o contraseña incorrectos',
          401,
        );
        const token = randomBytes(32).toString('hex');
        const publicUser = { username: user.username, nombre: user.nombre, rol: user.rol };
        sessions.set(token, { user: publicUser, expires: now + 8 * 3600000 });
        res.setHeader(
          'Set-Cookie',
          `pi_session=${token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=28800${secure}`,
        );
        return send(200, publicUser);
      }
      const token = req.headers.cookie
        ?.split(';')
        .map((v) => v.trim())
        .find((v) => v.startsWith('pi_session='))
        ?.slice(11);
      const session = sessions.get(token);
      fail(!session || session.expires < Date.now(), 'Inicia sesión para continuar', 401);
      // Cualquier usuario desactivado (chofer, ventas o dueño) pierde la sesión en la siguiente llamada.
      const vigente = (
        await db.query('SELECT activo FROM usuario_local WHERE username=$1', [
          session.user.username,
        ])
      ).rows[0];
      if (!vigente || vigente.activo !== true) {
        sessions.delete(token);
        for (const listener of listeners) if (listener.token === token) listener.res.end();
        fail(true, 'Inicia sesión para continuar', 401);
      }
      if (url.pathname === '/api/auth/me') return send(200, session.user);
      if (url.pathname === '/api/auth/logout') {
        fail(method !== 'POST', 'Método no permitido', 405);
        sessions.delete(token);
        for (const listener of listeners) if (listener.token === token) listener.res.end();
        res.setHeader(
          'Set-Cookie',
          `pi_session=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0${secure}`,
        );
        return send(200, { ok: true });
      }
      if (url.pathname === '/api/auth/password') {
        fail(method !== 'POST', 'Método no permitido', 405);
        const bucket = `pwd:${session.user.username}`;
        const now = Date.now();
        let attempt = attempts.get(bucket);
        if (!attempt || now - attempt.start > 60000) attempt = { start: now, count: 0 };
        fail(attempt.count >= 20, 'Espera un minuto antes de volver a intentar', 429);
        let changed;
        try {
          changed = await db.transaction((tx) => cambiarClavePropia(tx, session.user, body));
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            attempt.count++;
            attempts.set(bucket, attempt);
          }
          throw error;
        }
        cerrarSesiones(session.user.username, token);
        return send(200, changed);
      }
      if (url.pathname === '/api/usuarios' && method === 'GET') {
        return send(200, await db.transaction((tx) => listarVentas(tx, session.user)));
      }
      const claveVentas = /^\/api\/usuarios\/([^/]+)\/clave$/.exec(url.pathname);
      if (claveVentas) {
        fail(method !== 'POST', 'Método no permitido', 405);
        let username;
        try {
          username = decodeURIComponent(claveVentas[1]);
        } catch {
          throw new ApiError(400, 'Usuario inválido');
        }
        const reset = await db.transaction((tx) =>
          restablecerClaveVentas(tx, session.user, username, body),
        );
        cerrarSesiones(reset.username, null);
        return send(200, { ok: true });
      }
      if (url.pathname === '/api/events') {
        fail(method !== 'GET', 'Método no permitido', 405);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write('retry: 3000\n\n');
        const listener = { res, token };
        listeners.add(listener);
        req.on('close', () => listeners.delete(listener));
        return;
      }
      fail(!['GET', 'POST', 'PATCH', 'DELETE'].includes(method), 'Método no permitido', 405);
      const cambiaClaveChofer =
        method === 'PATCH' &&
        /^\/api\/choferes\/[^/]+$/.test(url.pathname) &&
        typeof body.password === 'string' &&
        body.password.length > 0;
      const result = await db.transaction((tx) =>
        execute(
          tx,
          session.user,
          method,
          url.pathname,
          method === 'GET' ? Object.fromEntries(url.searchParams) : body,
          {
            ...options,
            publicBase:
              url.pathname.includes('/payments/') && url.pathname.endsWith('/webpay')
                ? publicBaseUrl(process.env, req)
                : undefined,
          },
        ),
      );
      if (cambiaClaveChofer) {
        cerrarSesiones(decodeURIComponent(url.pathname.split('/')[3]).trim().toLowerCase(), null);
      }
      if (method !== 'GET') broadcast(url.pathname.split('/')[2]);
      // Exportaciones (PBI 75): descarga de archivo CSV en vez de JSON
      if (result?.file) {
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${result.file.name}"`,
        });
        return res.end(result.file.body);
      }
      return send(200, result);
    } catch (error) {
      if (error instanceof ApiError)
        return send(error.status, { error: error.message, ...(error.payload ?? {}) });
      if (error.code?.startsWith('23')) return send(409, { error: constraintMessage(error) });
      console.error('Error interno:', error.message);
      send(500, { error: 'No se pudo completar la operación' });
    }
  });
  // Al apagar, cerrar los canales abiertos para que server.close() no quede esperando
  server.on('close', () => {
    clearInterval(heartbeat);
    for (const listener of listeners) listener.res.end();
    listeners.clear();
  });
  const close = server.close.bind(server);
  server.close = (callback) => {
    for (const listener of listeners) listener.res.end();
    listeners.clear();
    return close(callback);
  };
  return server;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.loadEnvFile(root + '/.env');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  // En la nube (PostgreSQL gestionado) no hay base en disco que proteger con el candado local
  const cloud = Boolean(process.env.DATABASE_URL);
  await mkdir(root + '/.local', { recursive: true });
  const lock = root + '/.local/server.pid';
  if (!cloud)
    try {
      const pid = Number(await readFile(lock, 'utf8'));
      try {
        process.kill(pid, 0);
        console.error('Ya hay una instancia local activa.');
        process.exit(1);
      } catch (e) {
        // ESRCH: no existe; EPERM: el PID ya es de otro proceso (no es este servidor)
        if (e.code !== 'ESRCH' && e.code !== 'EPERM') throw e;
      }
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  if (!cloud) await writeFile(lock, String(process.pid));
  const db = await openDatabase();
  const server = createServer(db);
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? (process.env.RAILWAY_ENVIRONMENT ? '0.0.0.0' : '127.0.0.1');
  server.listen(port, host, () =>
    console.log(
      cloud
        ? `API (${db.mode}) escuchando en ${host}:${port}`
        : `API local: http://127.0.0.1:${port} — credenciales en .local/credenciales.txt`,
    ),
  );
  server.on('error', async (e) => {
    console.error(e.message);
    await db.close();
    await unlink(lock).catch(() => {});
    process.exit(1);
  });
  // Envía los avisos pendientes a clientes cada minuto (con reintentos controlados).
  // Si el ciclo anterior sigue en un reintento, el siguiente turno no abre otro.
  const dispatcher = createDispatchLoop(() => dispatchNotifications(db));
  const stop = () =>
    server.close(async () => {
      dispatcher.stop();
      await db.close();
      await unlink(lock).catch(() => {});
      process.exit(0);
    });
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
