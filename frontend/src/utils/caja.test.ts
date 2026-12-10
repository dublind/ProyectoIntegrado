import { describe, expect, it } from 'vitest';
import { porCobrar, recaudadoDelMes, recaudadoHoy, recaudadoPorMedio, resumenCaja, type PedidoCaja } from './caja';

const HOY = '2026-12-09';

const pedido = (extra: Partial<PedidoCaja> = {}): PedidoCaja => ({
  total: 7000,
  estado: 'pagado',
  medioPago: 'transferencia',
  fechaCreacion: '2026-12-09 10:15',
  tipo: 'entrega',
  ...extra
});

describe('Caja de indicadores', () => {
  it('sin pedidos, todo queda en cero', () => {
    const caja = resumenCaja([], HOY);
    expect(caja.hoy).toEqual({ monto: 0, cantidad: 0, ticketPromedio: 0 });
    expect(caja.porCobrar).toEqual({ monto: 0, cantidad: 0 });
    expect(caja.medios).toEqual({ webpay: 0, transferencia: 0 });
    expect(caja.mes).toEqual({ monto: 0, cantidad: 0, ticketPromedio: 0 });
  });

  it('recaudado hoy suma solo lo cobrado de ese día, de cualquier estado ya pagado', () => {
    const pedidos = [
      pedido({ total: 7000, estado: 'pagado', medioPago: 'webpay' }),
      pedido({ total: 3500, estado: 'entregado', medioPago: 'transferencia', fechaCreacion: '2026-12-09 18:40' }),
      pedido({ total: 2000, estado: 'en_despacho' }),
      pedido({ total: 1500, estado: 'programado' }),
      pedido({ total: 800, estado: 'parcial' }),
      pedido({ total: 400, estado: 'ausente' })
    ];
    expect(recaudadoHoy(pedidos, HOY)).toEqual({ monto: 15200, cantidad: 6, ticketPromedio: 2533 });
  });

  it('un pedido de otro día o del futuro no entra en lo recaudado hoy ni en el medio de pago', () => {
    const pedidos = [
      pedido({ total: 9000, fechaCreacion: '2026-12-08 23:59', medioPago: 'webpay' }),
      pedido({ total: 4000, fechaCreacion: '2026-12-10 00:01', medioPago: 'transferencia' }),
      pedido({ total: 5000, medioPago: 'webpay' })
    ];
    expect(recaudadoHoy(pedidos, HOY).monto).toBe(5000);
    expect(recaudadoPorMedio(pedidos, HOY)).toEqual({ webpay: 5000, transferencia: 0 });
  });

  it('lo pendiente de pago no se recauda, y sí entra en por cobrar aunque sea de otro día', () => {
    const pedidos = [
      pedido({ total: 11000, estado: 'pendiente_pago', fechaCreacion: '2026-11-02 09:00', medioPago: 'webpay' }),
      pedido({ total: 3000, estado: 'pendiente_pago', medioPago: 'transferencia' }),
      pedido({ total: 8000, estado: 'pagado', medioPago: 'transferencia' })
    ];
    expect(recaudadoHoy(pedidos, HOY)).toMatchObject({ monto: 8000, cantidad: 1 });
    expect(recaudadoPorMedio(pedidos, HOY)).toEqual({ webpay: 0, transferencia: 8000 });
    expect(porCobrar(pedidos)).toEqual({ monto: 14000, cantidad: 2 });
  });

  it('un cancelado y un retiro no se cobran ni quedan por cobrar', () => {
    const pedidos = [
      pedido({ total: 6000, estado: 'cancelado' }),
      pedido({ total: 0, tipo: 'retiro', estado: 'pagado' }),
      pedido({ total: 0, tipo: 'retiro', estado: 'pendiente_pago' }),
      pedido({ total: 4500, estado: 'entregado', medioPago: 'webpay' })
    ];
    const caja = resumenCaja(pedidos, HOY);
    expect(caja.hoy).toMatchObject({ monto: 4500, cantidad: 1 });
    expect(caja.porCobrar).toEqual({ monto: 0, cantidad: 0 });
    expect(caja.medios).toEqual({ webpay: 4500, transferencia: 0 });
  });

  it('el mes acumula desde el día 1 hasta hoy y deja fuera otros meses y el resto del mes', () => {
    const pedidos = [
      pedido({ total: 1000, fechaCreacion: '2026-11-30 23:59' }),
      pedido({ total: 2000, fechaCreacion: '2026-12-01 00:05' }),
      pedido({ total: 3000, fechaCreacion: '2026-12-08 12:00', medioPago: 'webpay' }),
      pedido({ total: 4000, fechaCreacion: '2026-12-09 09:00' }),
      pedido({ total: 9000, fechaCreacion: '2026-12-31 09:00' }),
      pedido({ total: 7000, fechaCreacion: '2027-01-01 09:00' }),
      pedido({ total: 5000, estado: 'pendiente_pago', fechaCreacion: '2026-12-03 09:00' })
    ];
    expect(recaudadoDelMes(pedidos, HOY)).toEqual({ monto: 9000, cantidad: 3, ticketPromedio: 3000 });
    expect(recaudadoDelMes(pedidos, '2026-12-01')).toEqual({ monto: 2000, cantidad: 1, ticketPromedio: 2000 });
  });

  it('el ticket promedio es cero sin pedidos cobrados y redondea al peso', () => {
    expect(recaudadoDelMes([], HOY).ticketPromedio).toBe(0);
    const pedidos = [
      pedido({ total: 1000, fechaCreacion: '2026-12-02 08:00' }),
      pedido({ total: 2001, fechaCreacion: '2026-12-04 08:00' })
    ];
    expect(recaudadoDelMes(pedidos, HOY)).toEqual({ monto: 3001, cantidad: 2, ticketPromedio: 1501 });
  });

  it('separa lo cobrado hoy entre Webpay y transferencia', () => {
    const pedidos = [
      pedido({ total: 10000, medioPago: 'webpay' }),
      pedido({ total: 2500, medioPago: 'webpay', estado: 'entregado' }),
      pedido({ total: 4000, medioPago: 'transferencia' }),
      pedido({ total: 9999, medioPago: 'webpay', estado: 'pendiente_pago' }),
      pedido({ total: 8888, medioPago: 'transferencia', fechaCreacion: '2026-12-01 11:00' })
    ];
    expect(recaudadoPorMedio(pedidos, HOY)).toEqual({ webpay: 12500, transferencia: 4000 });
    expect(resumenCaja(pedidos, HOY).hoy.monto).toBe(16500);
  });
});
