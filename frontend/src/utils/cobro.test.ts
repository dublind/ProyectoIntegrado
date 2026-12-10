import { describe, expect, it } from 'vitest';
import { etiquetaCobro, opcionesCobro } from './cobro';

describe('Menú Cobrar', () => {
  it('ofrece link de Webpay y transferencia en todo pedido pendiente, sin mirar el medio', () => {
    expect(opcionesCobro('pendiente_pago')).toEqual(['webpay', 'transferencia']);
    expect(opcionesCobro('pendiente_pago').map((opcion) => etiquetaCobro[opcion])).toEqual([
      'Link de Webpay',
      'Registrar transferencia',
    ]);
  });

  it('no ofrece cobro si el pedido ya no está pendiente de pago', () => {
    expect(opcionesCobro('pagado')).toEqual([]);
    expect(opcionesCobro('entregado')).toEqual([]);
    expect(opcionesCobro('cancelado')).toEqual([]);
  });
});
