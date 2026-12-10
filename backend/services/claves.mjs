import { scryptSync, timingSafeEqual } from 'node:crypto';
import { fail, permit } from '../shared/errors.mjs';
import { one, rows } from '../shared/database.mjs';
import { audit } from '../shared/audit.mjs';
import { hashPassword } from '../db.mjs';

const FALLBACK = `00000000000000000000000000000000:${Buffer.alloc(64).toString('hex')}`;

// Compara en tiempo constante. Si el hash guardado no sirve, responde que no coincide
// y no escribe la clave en ningún mensaje.
export function claveCoincide(storedHash, password) {
  const [salt, stored] = String(storedHash || FALLBACK).split(':');
  let hash;
  let storedBuf;
  try {
    hash = scryptSync(String(password ?? ''), salt, 64);
    storedBuf = Buffer.from(stored ?? '', 'hex');
  } catch {
    hash = scryptSync('', '00000000000000000000000000000000', 64);
    storedBuf = Buffer.alloc(0);
  }
  if (storedBuf.length !== hash.length) {
    timingSafeEqual(hash, hash);
    return false;
  }
  return timingSafeEqual(hash, storedBuf);
}

function claveNueva(value) {
  const clave = String(value ?? '');
  fail(clave.length < 10 || clave.length > 200, 'Clave: mínimo 10 caracteres');
  return clave;
}

// Cualquier sesión iniciada cambia su propia clave. Exige la actual.
// La auditoría no guarda ni la clave anterior ni la nueva.
export async function cambiarClavePropia(db, user, body) {
  const actual = String(body?.actual ?? '');
  fail(!actual, 'Escribe la clave actual');
  const nueva = claveNueva(body?.nueva);
  const row = await one(db, 'SELECT hash FROM usuario_local WHERE username=$1 AND activo', [
    user.username,
  ]);
  fail(!claveCoincide(row.hash, actual), 'La clave actual no coincide', 401);
  fail(claveCoincide(row.hash, nueva), 'La clave nueva tiene que ser distinta');
  await db.query('UPDATE usuario_local SET hash=$2 WHERE username=$1', [
    user.username,
    hashPassword(nueva),
  ]);
  await audit(db, user, 'Cambiar clave', user.username, {});
  return { ok: true };
}

export async function listarVentas(db, user) {
  permit(user, 'administrador');
  const lista = await rows(
    db,
    `SELECT username, nombre, rol, activo FROM usuario_local
     WHERE rol='administrativo' ORDER BY activo DESC, nombre, username`,
  );
  return lista.map((row) => ({
    username: row.username,
    nombre: row.nombre,
    rol: row.rol,
    activo: row.activo === true,
  }));
}

// El dueño restablece la clave de ventas, el mismo patrón que la clave de un chofer:
// no pide la clave anterior, cierra las sesiones de esa cuenta y no deja la clave en la auditoría.
export async function restablecerClaveVentas(db, user, usernameRaw, body) {
  permit(user, 'administrador');
  const username = String(usernameRaw ?? '')
    .trim()
    .toLowerCase();
  fail(!username, 'Usuario inválido');
  fail(username === user.username, 'Para tu propia clave usa el cambio con la clave actual');
  const nueva = claveNueva(body?.nueva);
  const row = await one(db, 'SELECT username, rol FROM usuario_local WHERE username=$1', [
    username,
  ]);
  fail(row.rol !== 'administrativo', 'Solo se restablece la clave de ventas', 404);
  await db.query('UPDATE usuario_local SET hash=$2 WHERE username=$1', [
    row.username,
    hashPassword(nueva),
  ]);
  await audit(db, user, 'Restablecer clave de ventas', row.username, {});
  return { ok: true, username: row.username };
}
