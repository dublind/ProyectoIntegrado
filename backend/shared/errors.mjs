export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const fail = (condition, message, status = 400) => {
  if (condition) {
    throw new ApiError(status, message);
  }
};

export function permit(user, ...roles) {
  fail(!roles.includes(user.rol), 'Acción no permitida para tu perfil', 403);
}

// Un 23505/23503 llega cuando la regla de negocio no alcanzó a explicarse
// (por ejemplo, el pedido ya está en esa ruta). El texto dice qué hacer.
export function constraintMessage(error) {
  const constraint = String(error?.constraint ?? '');
  if (constraint.includes('turno_id') && constraint.includes('pedido_id')) {
    return 'Ese pedido ya está en la ruta. Recarga el calendario antes de volver a intentarlo.';
  }
  if (constraint.includes('vehiculo') || constraint === 'turno_fecha_nombre_key') {
    return 'El furgón ya tiene un turno ese día. Recarga la pantalla y usa ese turno.';
  }
  if (constraint.includes('evento')) {
    return 'Esa operación ya quedó registrada. Recarga la pantalla: no hace falta repetirla.';
  }
  if (error?.code === '23505') {
    return 'Ese dato ya existe. Recarga la pantalla antes de volver a intentarlo.';
  }
  if (error?.code === '23503') {
    return 'Falta un dato relacionado (cliente, pedido o furgón). Recarga la pantalla.';
  }
  if (error?.code === '23514') {
    return 'Los datos no cumplen una regla del sistema. Revisa cantidades y estados antes de reintentar.';
  }
  return 'Los datos no cumplen las restricciones del modelo. Recarga la pantalla antes de volver a intentarlo.';
}
