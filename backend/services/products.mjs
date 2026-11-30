import { fail, permit } from '../shared/errors.mjs';
import { integer } from '../shared/validation.mjs';
import { one, rows } from '../shared/database.mjs';
import { audit } from '../shared/audit.mjs';

// Formatos de bidón a la venta (20 L, 10 L): precio y cupos que ocupa cada uno en el furgón
export async function listProducts(db) {
  return rows(
    db,
    'SELECT id_producto, codigo, nombre, litros, precio, cupos, activo FROM producto ORDER BY litros DESC, id_producto',
  );
}

// Formato pedido o, si no se indica, el bidón de 20 L (clientes y datos anteriores al catálogo)
export async function productFor(db, productId) {
  if (productId === undefined || productId === null || productId === '') {
    return one(db, "SELECT * FROM producto WHERE codigo='BIDON'");
  }
  return one(db, 'SELECT * FROM producto WHERE id_producto=$1', [
    integer(productId, 'Formato', 1, 2147483647),
  ]);
}

export async function handleProducts(db, user, method, id, action, body) {
  if (method === 'GET' && !id) {
    return listProducts(db);
  }
  fail(method !== 'PATCH' || !id || action, 'Ruta no encontrada', 404);
  // Precio y equivalencia en el furgón los define el administrador
  permit(user, 'administrador');
  const product = await one(db, 'SELECT * FROM producto WHERE id_producto=$1 FOR UPDATE', [id]);
  const precio =
    body.precio === undefined ? Number(product.precio) : integer(body.precio, 'Precio', 1, 1000000);
  const cupos = body.cupos === undefined ? Number(product.cupos) : Number(body.cupos);
  fail(!Number.isFinite(cupos) || cupos <= 0 || cupos > 10, 'Cupos en el furgón: valor inválido');
  fail(Math.round(cupos * 100) !== cupos * 100, 'Cupos en el furgón: máximo dos decimales');
  const activo = body.activo === undefined ? product.activo : body.activo === true;
  if (!activo) {
    fail(
      !(await rows(db, 'SELECT 1 FROM producto WHERE activo AND id_producto<>$1', [id])).length,
      'Debe quedar al menos un formato a la venta',
      409,
    );
  }
  const updated = await one(
    db,
    'UPDATE producto SET precio=$2, cupos=$3, activo=$4 WHERE id_producto=$1 RETURNING id_producto, codigo, nombre, litros, precio, cupos, activo',
    [id, precio, cupos, activo],
  );
  await audit(db, user, 'Actualizar formato', id, { precio, cupos, activo });
  return updated;
}
