import { ApiError } from './shared/errors.mjs';
import { getState } from './services/state.mjs';
import { handleClients } from './services/clients.mjs';
import { handleAddresses } from './services/addresses.mjs';
import { handleOrders } from './services/orders.mjs';
import { handlePayments } from './services/payments.mjs';
import { handleVehicles } from './services/vehicles.mjs';
import { handleTurns } from './services/turns.mjs';
import { handleStops } from './services/stops.mjs';
import { handleReturns } from './services/returns.mjs';
import { handleInventory } from './services/inventory.mjs';
import { handleProducts } from './services/products.mjs';
import { handleNotifications } from './services/notifications.mjs';
import { handleRequests } from './services/whatsapp.mjs';
import { handleExport } from './services/exports.mjs';
import { handleChoferes } from './services/choferes.mjs';

// Mantener los exports que utiliza el servidor y cualquier consumidor local.
export { ApiError, fail, permit } from './shared/errors.mjs';
export { move } from './services/inventory.mjs';
export { getState } from './services/state.mjs';

const handlers = {
  clients: handleClients,
  addresses: handleAddresses,
  orders: handleOrders,
  payments: handlePayments,
  vehicles: handleVehicles,
  turns: handleTurns,
  stops: handleStops,
  returns: handleReturns,
  inventory: handleInventory,
  products: handleProducts,
  notifications: handleNotifications,
  requests: handleRequests,
};

export async function execute(db, user, method, url, body, context = {}) {
  const parts = url.split('/').filter(Boolean);
  const resource = parts[1];
  // /recurso/:id/accion o /recurso/accion (acción sin registro, ej. POST /orders/retrieval)
  const numeric = parts[2] === undefined || /^\d+$/.test(parts[2]);
  const id = numeric ? Number(parts[2]) : 0;
  const action = numeric ? parts[3] : parts[2];
  if (resource === 'state' && method === 'GET') {
    return getState(db, user);
  }
  if (resource === 'export') {
    return handleExport(db, user, method, null, null, body, { ...context, resource: parts[2] });
  }
  if (resource === 'stops' && action !== 'deliver') {
    throw new ApiError(404, 'Ruta no encontrada');
  }
  // El username del chofer no es numérico: /choferes, /choferes/:username y /choferes/:username/accion
  if (resource === 'choferes') {
    return handleChoferes(db, user, method, parts[2] ?? '', parts[3] ?? '', body);
  }
  const handler = Object.hasOwn(handlers, resource) ? handlers[resource] : undefined;
  if (!handler) {
    throw new ApiError(404, 'Ruta no encontrada');
  }
  return handler(db, user, method, id, action, body, context);
}
