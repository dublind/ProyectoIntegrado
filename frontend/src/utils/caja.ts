// Caja del panel: mismas reglas que los indicadores de ventas.
// Un pedido está cobrado si no es retiro, no está pendiente de pago y no está cancelado
// (pagado, programado, en ruta, entregado, parcial o ausente: el cobro es anticipado).
// Por cobrar reúne todos los pedidos de venta en estado pendiente_pago, de cualquier fecha.
import type { Pedido } from '../types';

export type PedidoCaja = Pick<Pedido, 'total' | 'estado' | 'medioPago' | 'fechaCreacion' | 'tipo'>;

export interface SumaCaja {
  monto: number;
  cantidad: number;
  ticketPromedio: number;
}

export interface ResumenCaja {
  hoy: SumaCaja;
  porCobrar: { monto: number; cantidad: number };
  medios: { webpay: number; transferencia: number };
  mes: SumaCaja;
}

const diaDe = (fecha: string) => fecha.slice(0, 10);

export const pedidoDeVenta = (p: PedidoCaja) => p.tipo !== 'retiro';

export const pedidoCobrado = (p: PedidoCaja) =>
  pedidoDeVenta(p) && p.estado !== 'pendiente_pago' && p.estado !== 'cancelado';

export const pedidoPendientePago = (p: PedidoCaja) => pedidoDeVenta(p) && p.estado === 'pendiente_pago';

function suma(pedidos: readonly PedidoCaja[]): SumaCaja {
  const monto = pedidos.reduce((acc, p) => acc + p.total, 0);
  const cantidad = pedidos.length;
  return { monto, cantidad, ticketPromedio: cantidad ? Math.round(monto / cantidad) : 0 };
}

/** Pedidos cobrados cuya fecha de creación cae en el día `hoy` (YYYY-MM-DD). */
export function recaudadoHoy(pedidos: readonly PedidoCaja[], hoy: string): SumaCaja {
  const dia = diaDe(hoy);
  return suma(pedidos.filter(p => pedidoCobrado(p) && diaDe(p.fechaCreacion) === dia));
}

/** Todo lo que sigue pendiente de pago, sin importar el día en que entró el pedido. */
export function porCobrar(pedidos: readonly PedidoCaja[]) {
  const lista = pedidos.filter(pedidoPendientePago);
  const total = suma(lista);
  return { monto: total.monto, cantidad: total.cantidad };
}

/** Cobrado hoy, separado por medio de pago (webpay | transferencia). */
export function recaudadoPorMedio(pedidos: readonly PedidoCaja[], hoy: string) {
  const dia = diaDe(hoy);
  const delDia = pedidos.filter(p => pedidoCobrado(p) && diaDe(p.fechaCreacion) === dia);
  const de = (medio: PedidoCaja['medioPago']) =>
    delDia.filter(p => p.medioPago === medio).reduce((acc, p) => acc + p.total, 0);
  return { webpay: de('webpay'), transferencia: de('transferencia') };
}

/** Cobrado desde el día 1 del mes de `hoy` hasta ese día, inclusive. */
export function recaudadoDelMes(pedidos: readonly PedidoCaja[], hoy: string): SumaCaja {
  const dia = diaDe(hoy);
  const inicio = `${dia.slice(0, 7)}-01`;
  return suma(pedidos.filter(p => {
    if (!pedidoCobrado(p)) return false;
    const fecha = diaDe(p.fechaCreacion);
    return fecha >= inicio && fecha <= dia;
  }));
}

export function resumenCaja(pedidos: readonly PedidoCaja[], hoy: string): ResumenCaja {
  return {
    hoy: recaudadoHoy(pedidos, hoy),
    porCobrar: porCobrar(pedidos),
    medios: recaudadoPorMedio(pedidos, hoy),
    mes: recaudadoDelMes(pedidos, hoy)
  };
}
