import { randomUUID } from 'node:crypto';
import { ApiError, fail, permit } from '../shared/errors.mjs';
import { integer, text, eventKey } from '../shared/validation.mjs';
import { one, rows } from '../shared/database.mjs';
import { audit } from '../shared/audit.mjs';
import { productFor } from './products.mjs';

// Saldo de una ubicación y condición; con formato, solo de ese formato (20 L o 10 L)
export async function getBalance(db, location, condition, productId = null) {
  return Number(
    (
      await one(
        db,
        `SELECT COALESCE(SUM(saldo),0) AS n FROM v_saldo_inventario s JOIN ubicacion u USING(id_ubicacion)
         WHERE u.codigo=$1 AND s.condicion=$2 AND ($3::INT IS NULL OR s.id_producto=$3)`,
        [location, condition, productId],
      )
    ).n,
  );
}

// Formato del movimiento: el indicado, el del pedido o, por omisión, el bidón de 20 L
async function productOf(db, productId, orderId) {
  if (productId) return productId;
  if (orderId) {
    const order = (
      await rows(db, 'SELECT id_producto FROM pedido WHERE id_pedido=$1', [orderId])
    )[0];
    if (order?.id_producto) return order.id_producto;
  }
  return (await one(db, "SELECT id_producto FROM producto WHERE codigo='BIDON'")).id_producto;
}

export async function move(
  db,
  user,
  {
    tipo,
    cantidad,
    origen,
    condicionOrigen,
    destino,
    condicionDestino,
    pedido = null,
    turno = null,
    producto = null,
    observacion,
    evento,
  },
) {
  integer(cantidad, 'Cantidad');
  fail(!observacion?.trim(), 'Se requiere motivo del movimiento');
  if (
    evento &&
    (await rows(db, 'SELECT id_movimiento FROM movimiento_inventario WHERE evento=$1', [evento]))
      .length
  ) {
    return;
  }
  const from = await one(db, 'SELECT * FROM ubicacion WHERE codigo=$1', [origen]);
  const to = await one(db, 'SELECT * FROM ubicacion WHERE codigo=$1', [destino]);
  const productId = await productOf(db, producto, pedido);
  if (from.tipo !== 'EXTERNA') {
    fail(
      (await getBalance(db, origen, condicionOrigen, productId)) < cantidad,
      'Stock insuficiente',
      409,
    );
  }
  await db.query(
    `INSERT INTO movimiento_inventario(codigo_tipo_movimiento,id_producto,cantidad,id_ubicacion_origen,condicion_origen,id_ubicacion_destino,condicion_destino,id_pedido,responsable,observacion,evento,turno_id)
  VALUES ($1,$12,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      tipo,
      cantidad,
      from.id_ubicacion,
      condicionOrigen,
      to.id_ubicacion,
      condicionDestino,
      pedido,
      user.username,
      observacion,
      evento ?? randomUUID(),
      turno,
      productId,
    ],
  );
}

export async function handleInventory(db, user, method, id, action, body) {
  if (action === 'classify') {
    permit(user, 'administrador', 'administrativo');
    const report = await one(db, 'SELECT * FROM reporte_rotura WHERE id=$1', [id]);
    if (report.clasificado) {
      return { ok: true };
    }
    // Turno cuyo furgón trae el botellón roto (la parada del reporte o la ruta abierta del pedido)
    const turn = (
      await rows(
        db,
        `SELECT pa.turno_id FROM parada pa JOIN turno t ON t.id=pa.turno_id
         WHERE ($1::INT IS NOT NULL AND pa.id=$1) OR ($1::INT IS NULL AND pa.pedido_id=$2 AND t.estado='en_ruta')
         ORDER BY pa.id DESC LIMIT 1`,
        [report.parada_id, report.pedido_id],
      )
    )[0];
    await move(db, user, {
      tipo: 'ROTURA',
      cantidad: report.cantidad,
      origen: 'TRANSITO',
      condicionOrigen: 'LLENO',
      destino: 'ROTOS',
      condicionDestino: 'ROTO',
      pedido: report.pedido_id,
      turno: turn?.turno_id ?? null,
      observacion: 'Clasificación administrativa de reporte ' + id,
      evento: 'clasificar-' + id,
    });
    await db.query(
      'UPDATE reporte_rotura SET clasificado=TRUE,clasificado_por=$2,clasificado_en=now() WHERE id=$1',
      [id, user.username],
    );
    await audit(db, user, 'Clasificar roto', id);
    return { ok: true };
  }

  permit(user, 'administrador');
  const count = integer(body.cantidad, 'Cantidad');
  // Embotellación, ingreso y baja se registran por formato (20 L por omisión)
  const product = await productFor(db, body.id_producto);

  if (action === 'writeoff') {
    fail(
      body.revisado !== true || body.eliminado !== true,
      'Confirma revisión y eliminación física',
    );
    await move(db, user, {
      tipo: 'BAJA',
      cantidad: count,
      origen: body.origen === 'BODEGA' ? 'BODEGA' : 'ROTOS',
      condicionOrigen: 'ROTO',
      destino: 'EXTERNO',
      condicionDestino: 'ROTO',
      producto: product.id_producto,
      observacion: text(body.motivo, 'Motivo de baja', 300),
      evento: eventKey(body),
    });
  } else if (action === 'fill') {
    await move(db, user, {
      tipo: 'LLENADO',
      cantidad: count,
      origen: 'BODEGA',
      condicionOrigen: 'VACIO',
      destino: 'BODEGA',
      condicionDestino: 'LLENO',
      producto: product.id_producto,
      observacion: 'Embotellación registrada por administrador',
      evento: eventKey(body),
    });
  } else if (action === 'initial') {
    await move(db, user, {
      tipo: 'INGRESO',
      cantidad: count,
      origen: 'EXTERNO',
      condicionOrigen: 'LLENO',
      destino: 'BODEGA',
      condicionDestino: 'LLENO',
      producto: product.id_producto,
      observacion: text(body.motivo, 'Motivo de ingreso', 300),
      evento: eventKey(body),
    });
  } else {
    throw new ApiError(404, 'Operación desconocida');
  }
  await audit(db, user, 'Movimiento de inventario', action, {
    cantidad: count,
    formato: product.codigo,
  });
  return { ok: true };
}
