import { ApiError, fail, permit } from '../shared/errors.mjs';
import { text } from '../shared/validation.mjs';
import { one, rows } from '../shared/database.mjs';
import { audit, changeState } from '../shared/audit.mjs';
import { getOrder, enqueueOrder, isPaid } from './orders.mjs';
import { getBalance, move } from './inventory.mjs';
import { notifyDispatch } from './notifications.mjs';
import { permitTurnActor, saveRoute, turnLoad, spaceFor, cuposText } from './planning.mjs';

export async function handleTurns(db, user, method, id, action, body) {
  if (method === 'POST' && !id && !action) {
    permit(user, 'administrador', 'administrativo');
    return createTurn(db, user, body);
  }

  // Bloquea el turno: salir y cerrar a la vez (o dos veces) se resuelve en orden
  const turn = await one(db, 'SELECT * FROM turno WHERE id=$1 FOR UPDATE', [id]);

  // El chofer carga, sale y cierra su propia ruta desde la app
  if (action === 'start') {
    permitTurnActor(user, turn);
    return startTurn(db, user, id, turn);
  }

  if (action === 'close') {
    permitTurnActor(user, turn);
    return closeTurn(db, user, id, turn);
  }

  if (action === 'route') {
    return saveRoute(db, user, turn, body);
  }

  permit(user, 'administrador', 'administrativo');
  if (action === 'reopen') {
    return reopenTurn(db, user, id, turn);
  }
  if (action === 'vehicle') {
    return assignVehicle(db, user, id, body, turn);
  }
  throw new ApiError(404, 'Ruta no encontrada');
}

async function createTurn(db, user, body) {
  fail(!/^\d{4}-\d{2}-\d{2}$/.test(body.fecha), 'Fecha inválida');
  if (body.vehiculo_id) {
    fail(
      (
        await rows(db, 'SELECT 1 FROM turno WHERE vehiculo_id=$1 AND fecha=$2', [
          Number(body.vehiculo_id),
          body.fecha,
        ])
      ).length,
      'El furgón ya tiene un turno ese día',
      409,
    );
  }
  await one(db, "SELECT 1 FROM usuario_local WHERE username=$1 AND rol='chofer' AND activo", [
    body.chofer,
  ]);
  const turn = await one(
    db,
    'INSERT INTO turno(fecha,nombre,chofer,vehiculo_id) VALUES ($1,$2,$3,$4) RETURNING *',
    [body.fecha, text(body.nombre, 'Turno', 40), body.chofer, body.vehiculo_id ?? null],
  );
  for (const currentOrder of await rows(
    db,
    'SELECT id_pedido FROM pedido WHERE entregados<cantidad',
  )) {
    await enqueueOrder(db, user, currentOrder.id_pedido, turn.id);
  }
  await audit(db, user, 'Crear turno', turn.id);
  return turn;
}

async function assignVehicle(db, user, id, body, turn) {
  fail(turn.estado !== 'preparacion', 'Solo puede cambiarse vehículo durante planificación', 409);
  if (body.vehiculo_id) {
    const vehicle = await one(db, 'SELECT * FROM vehiculo WHERE id=$1 AND activo', [
      Number(body.vehiculo_id),
    ]);
    fail((await turnLoad(db, id)) > vehicle.capacidad, 'Capacidad insuficiente', 409);
    fail(
      (
        await rows(db, 'SELECT 1 FROM turno WHERE vehiculo_id=$1 AND fecha=$2 AND id<>$3', [
          vehicle.id,
          turn.fecha,
          id,
        ])
      ).length,
      'El furgón ya tiene un turno ese día',
      409,
    );
  }
  await db.query('UPDATE turno SET vehiculo_id=$1 WHERE id=$2', [body.vehiculo_id ?? null, id]);
  await audit(db, user, 'Asignar vehículo', id);
  return { ok: true };
}

async function startTurn(db, user, id, turn) {
  fail(turn.estado !== 'preparacion', 'Turno ya iniciado o finalizado', 409);
  fail(!turn.vehiculo_id, 'Asigna un vehículo antes de salir', 409);
  const vehicle = await one(db, 'SELECT * FROM vehiculo WHERE id=$1 AND activo', [
    turn.vehiculo_id,
  ]);
  const stops = await rows(db, "SELECT * FROM parada WHERE turno_id=$1 AND estado='planificada'", [
    id,
  ]);
  fail(!stops.length, 'No hay pedidos en el turno');
  const reopened = await timesReopened(db, id);
  const orders = new Map();
  for (const stop of stops) orders.set(stop.pedido_id, await getOrder(db, stop.pedido_id));
  // Capacidad en cupos: cada formato ocupa lo que indica el catálogo (20 L = 1 cupo)
  const space = stops.reduce(
    (n, stop) => n + spaceFor(orders.get(stop.pedido_id), stop.cantidad),
    0,
  );
  fail(
    space > vehicle.capacidad,
    `Capacidad insuficiente: la carga ocupa ${cuposText(space)} cupos y el furgón tiene ${vehicle.capacidad}.`,
    409,
  );
  // Llenos necesarios por formato contra lo disponible en bodega de ese formato
  const needed = new Map();
  for (const stop of stops) {
    const order = orders.get(stop.pedido_id);
    if (order.tipo === 'retiro') continue;
    const item = needed.get(order.id_producto) ?? { litros: order.litros, n: 0 };
    item.n += stop.cantidad;
    needed.set(order.id_producto, item);
  }
  let full = 0;
  for (const [productId, item] of needed) {
    const available = await getBalance(db, 'BODEGA', 'LLENO', productId);
    fail(
      item.n > available,
      `Faltan llenos de ${item.litros} L en bodega: se necesitan ${item.n} y hay ${available}.`,
      409,
    );
    full += item.n;
  }
  for (const stop of stops) {
    const currentOrder = orders.get(stop.pedido_id);
    const retrieval = currentOrder.tipo === 'retiro';
    fail(
      !retrieval && (currentOrder.autorizacion === 'PENDIENTE' || !isPaid(currentOrder)),
      'Hay pedidos sin pago o autorización',
      409,
    );
    if (!retrieval) {
      await move(db, user, {
        tipo: 'DESPACHO',
        cantidad: stop.cantidad,
        origen: 'BODEGA',
        condicionOrigen: 'LLENO',
        destino: 'TRANSITO',
        condicionDestino: 'LLENO',
        pedido: currentOrder.id_pedido,
        turno: id,
        observacion: 'Carga autorizada del turno ' + id,
        evento: reopened
          ? `carga-${id}-r${reopened}-${currentOrder.id_pedido}`
          : `carga-${id}-${currentOrder.id_pedido}`,
      });
    }
    await changeState(
      db,
      user,
      currentOrder.id_pedido,
      'En reparto',
      retrieval ? 'Salida a retiro de envases' : 'Carga y salida',
    );
    if (!retrieval) await notifyDispatch(db, id, currentOrder.id_pedido);
    await db.query("UPDATE parada SET estado='en_ruta' WHERE id=$1", [stop.id]);
  }
  await db.query("UPDATE turno SET estado='en_ruta' WHERE id=$1", [id]);
  await audit(db, user, 'Iniciar turno', id, { llenos: full });
  return { ok: true };
}

// Lo que hay que descargar al cierre, por formato y condición: lo que lleva el turno según sus
// movimientos o, sin otra ruta abierta, todo lo que quede en tránsito
async function toUnload(db, turnId, onlyThisTurn) {
  return onlyThisTurn
    ? rows(
        db,
        `SELECT id_producto, 'LLENO' AS condicion, llenos AS n FROM v_carga_turno_producto WHERE turno_id=$1
         UNION ALL
         SELECT id_producto, 'VACIO', vacios FROM v_carga_turno_producto WHERE turno_id=$1`,
        [turnId],
      )
    : rows(
        db,
        `SELECT s.id_producto, s.condicion, s.saldo AS n
         FROM v_saldo_inventario s JOIN ubicacion u USING (id_ubicacion)
         WHERE u.codigo='TRANSITO' AND s.condicion IN ('LLENO','VACIO')`,
      );
}

const listaCorta = (nombres) => {
  const visibles = nombres.slice(0, 4);
  const resto = nombres.length - visibles.length;
  return visibles.join(', ') + (resto > 0 ? ` y ${resto} más` : '');
};

async function closeTurn(db, user, id, turn) {
  fail(
    turn.estado !== 'en_ruta',
    turn.estado === 'finalizado'
      ? 'La ruta ya está cerrada. Recarga la pantalla: no hace falta volver a cerrarla.'
      : 'La ruta todavía está en bodega. El chofer debe confirmar la carga antes de cerrarla.',
    409,
  );
  const pending = await rows(
    db,
    `SELECT c.nombre
     FROM parada pa
     JOIN pedido p ON p.id_pedido = pa.pedido_id
     JOIN cliente c ON c.id_cliente = p.id_cliente
     WHERE pa.turno_id = $1 AND pa.estado = 'en_ruta'
     ORDER BY pa.orden NULLS LAST, pa.id`,
    [id],
  );
  fail(
    pending.length,
    `Quedan ${pending.length} parada(s) sin resolver (${listaCorta(pending.map((row) => row.nombre))}). Ciérralas en la app del chofer antes de descargar el furgón.`,
    409,
  );
  const reports = await rows(
    db,
    `SELECT 1 FROM reporte_rotura r
     WHERE NOT r.clasificado
       AND (r.parada_id IN (SELECT id FROM parada WHERE turno_id=$1)
            OR (r.parada_id IS NULL AND r.pedido_id IN (SELECT pedido_id FROM parada WHERE turno_id=$1)))`,
    [id],
  );
  fail(
    reports.length,
    `Hay ${reports.length} reporte(s) de rotura sin clasificar. La oficina debe clasificarlos en «Roturas por clasificar» antes del cierre. No reintentes hasta entonces.`,
    409,
  );
  // Movimientos anteriores al registro por turno no llevan turno: si no hay otra ruta abierta,
  // se descarga todo lo que quede en tránsito (comportamiento original de un solo turno)
  const otherRoutes = (
    await rows(db, "SELECT 1 FROM turno WHERE estado='en_ruta' AND id<>$1", [id])
  ).length;
  // Una ruta reabierta se vuelve a cerrar: cada cierre lleva su propia clave de evento
  const reopened = await timesReopened(db, id);
  const unloaded = { LLENO: 0, VACIO: 0 };
  for (const row of await toUnload(db, id, otherRoutes > 0)) {
    const n = Number(row.n);
    if (n <= 0) continue;
    unloaded[row.condicion] += n;
    await move(db, user, {
      tipo: 'TRASLADO',
      cantidad: n,
      origen: 'TRANSITO',
      condicionOrigen: row.condicion,
      destino: 'BODEGA',
      condicionDestino: row.condicion,
      turno: id,
      producto: row.id_producto,
      observacion: 'Descarga y cuadratura al cierre',
      evento: `cierre-${id}${reopened ? `-r${reopened}` : ''}-${row.condicion}-${row.id_producto}`,
    });
  }
  // Las ausencias no resueltas vuelven a "por planificar" con su pago original
  for (const stop of await rows(
    db,
    "SELECT pedido_id FROM parada WHERE turno_id=$1 AND estado='ausente'",
    [id],
  )) {
    await changeState(db, user, stop.pedido_id, 'Pagado', 'No entregado: vuelve a por planificar');
  }
  await db.query("UPDATE turno SET estado='finalizado' WHERE id=$1", [id]);
  await audit(db, user, 'Cerrar turno', id, { llenos: unloaded.LLENO, vacios: unloaded.VACIO });
  return { ok: true, llenos: unloaded.LLENO, vacios: unloaded.VACIO };
}

async function timesReopened(db, id) {
  return (
    await one(
      db,
      "SELECT COUNT(*)::INT AS n FROM auditoria WHERE accion='Reabrir turno' AND entidad=$1",
      [String(id)],
    )
  ).n;
}

// La oficina reabre una ruta ya cerrada (de hoy o futura) para agregarle pedidos.
// Lo entregado queda como está; la ruta vuelve a bodega y el chofer confirma la nueva carga.
async function reopenTurn(db, user, id, turn) {
  fail(turn.estado !== 'finalizado', 'Solo se reabre una ruta cerrada', 409);
  fail(
    (await one(db, 'SELECT $1::date < CURRENT_DATE - 1 AS pasado', [turn.fecha])).pasado,
    'No se reabre la ruta de un día que ya pasó',
    409,
  );
  if (turn.vehiculo_id) {
    fail(
      (
        await rows(db, "SELECT 1 FROM turno WHERE vehiculo_id=$1 AND estado='en_ruta' AND id<>$2", [
          turn.vehiculo_id,
          id,
        ])
      ).length,
      'El furgón está en otra ruta: ciérrala antes de reabrir esta',
      409,
    );
  }
  // Las ausencias ya volvieron a "por planificar" al cerrar: no deben bloquear esos pedidos
  await db.query("UPDATE parada SET estado='reprogramada' WHERE turno_id=$1 AND estado='ausente'", [
    id,
  ]);
  await db.query("UPDATE turno SET estado='preparacion' WHERE id=$1", [id]);
  await audit(db, user, 'Reabrir turno', id);
  return { ok: true };
}
