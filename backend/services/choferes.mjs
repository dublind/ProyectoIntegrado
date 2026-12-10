import { ApiError, fail, permit } from '../shared/errors.mjs';
import { text } from '../shared/validation.mjs';
import { one, rows } from '../shared/database.mjs';
import { audit } from '../shared/audit.mjs';
import { hashPassword } from '../db.mjs';

const USERNAME = /^[a-z0-9._-]{3,32}$/;

function usernameDe(value) {
  const username = String(value ?? '')
    .trim()
    .toLowerCase();
  fail(
    !USERNAME.test(username),
    'Usuario: entre 3 y 32 caracteres, solo minúsculas, números, punto, guion o guion bajo',
  );
  return username;
}

// La clave vacía en una edición no la cambia. En el alta es obligatoria.
function claveDe(value, obligatoria) {
  if (!obligatoria && (value === undefined || value === null || value === '')) return null;
  const clave = String(value ?? '');
  fail(clave.length < 10 || clave.length > 200, 'Clave: mínimo 10 caracteres');
  return clave;
}

function publico(row) {
  return {
    username: row.username,
    nombre: row.nombre,
    rol: 'chofer',
    activo: row.activo === true,
  };
}

async function choferDe(db, username) {
  return one(
    db,
    "SELECT username, nombre, rol, activo FROM usuario_local WHERE username=$1 AND rol='chofer'",
    [username],
  );
}

// Alta, edición y baja de choferes. Solo el administrador (dueño). No crea otros perfiles.
export async function handleChoferes(db, user, method, usernameRaw, action, body) {
  permit(user, 'administrador');

  if (method === 'GET' && !usernameRaw) {
    const lista = await rows(
      db,
      `SELECT username, nombre, rol, activo FROM usuario_local
       WHERE rol='chofer' ORDER BY activo DESC, nombre, username`,
    );
    return lista.map(publico);
  }

  if (method === 'POST' && !usernameRaw) {
    const username = usernameDe(body.username);
    const nombre = text(body.nombre, 'Nombre', 100);
    const clave = claveDe(body.password, true);
    fail(
      (await rows(db, 'SELECT 1 FROM usuario_local WHERE username=$1', [username])).length > 0,
      'Ya existe un usuario con ese nombre',
      409,
    );
    const row = await one(
      db,
      `INSERT INTO usuario_local(username, nombre, rol, hash)
       VALUES ($1, $2, 'chofer', $3)
       RETURNING username, nombre, rol, activo`,
      [username, nombre, hashPassword(clave)],
    );
    await db.query(
      `INSERT INTO operador(username, nombre) VALUES ($1, $2)
       ON CONFLICT (username) DO UPDATE SET nombre = EXCLUDED.nombre, activo = TRUE`,
      [username, nombre],
    );
    await audit(db, user, 'Crear chofer', username, { nombre });
    return publico(row);
  }

  const username = usernameDe(usernameRaw);
  await choferDe(db, username);

  if (method === 'PATCH' && !action) {
    const actual = await choferDe(db, username);
    const nombre = body.nombre === undefined ? actual.nombre : text(body.nombre, 'Nombre', 100);
    const clave = claveDe(body.password, false);
    const row = await one(
      db,
      `UPDATE usuario_local
       SET nombre = $2, hash = COALESCE($3, hash)
       WHERE username = $1 AND rol = 'chofer'
       RETURNING username, nombre, rol, activo`,
      [username, nombre, clave ? hashPassword(clave) : null],
    );
    await db.query('UPDATE operador SET nombre = $2 WHERE username = $1', [username, nombre]);
    await audit(db, user, 'Editar chofer', username, { nombre });
    return publico(row);
  }

  if (method === 'POST' && action === 'desactivar') {
    fail(
      (
        await rows(db, "SELECT 1 FROM turno WHERE chofer = $1 AND estado = 'en_ruta' LIMIT 1", [
          username,
        ])
      ).length > 0,
      'Este chofer tiene una ruta en curso. Ciérrala antes de desactivarlo.',
      409,
    );
    const row = await one(
      db,
      `UPDATE usuario_local SET activo = FALSE
       WHERE username = $1 AND rol = 'chofer'
       RETURNING username, nombre, rol, activo`,
      [username],
    );
    await db.query('UPDATE operador SET activo = FALSE WHERE username = $1', [username]);
    await audit(db, user, 'Desactivar chofer', username);
    return publico(row);
  }

  if (method === 'POST' && action === 'activar') {
    const row = await one(
      db,
      `UPDATE usuario_local SET activo = TRUE
       WHERE username = $1 AND rol = 'chofer'
       RETURNING username, nombre, rol, activo`,
      [username],
    );
    await db.query('UPDATE operador SET activo = TRUE WHERE username = $1', [username]);
    await audit(db, user, 'Activar chofer', username);
    return publico(row);
  }

  throw new ApiError(404, 'Ruta no encontrada');
}
