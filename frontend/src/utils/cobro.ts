export type OpcionCobro = 'webpay' | 'transferencia';

export const etiquetaCobro: Record<OpcionCobro, string> = {
  webpay: 'Link de Webpay',
  transferencia: 'Registrar transferencia',
};

// El medio acordado al crear el pedido no cierra ninguna vía de cobro.
export function opcionesCobro(estado: string): OpcionCobro[] {
  if (estado !== 'pendiente_pago') return [];
  return ['webpay', 'transferencia'];
}
