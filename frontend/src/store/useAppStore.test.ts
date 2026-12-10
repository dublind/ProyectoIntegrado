import { afterEach, describe, expect, it, vi } from 'vitest';
import { auditar, mapearEstado } from './mapeo';
import type { Row } from '../services/api';

const HOY = '2026-11-16';

// Estado mínimo de la API (mismas columnas que GET /api/state)
function api(extra: Row = {}): Row {
  return {
    clientes: [{ id_cliente: 1, nombre: 'Carolina', telefono: '+56987654321', activo: true }],
    direcciones: [{ id_direccion: 10, id_cliente: 1, calle: 'Av. Providencia', numero: '1245', comuna: 'Providencia', latitud: -33.43, longitud: -70.61, activo: true }],
    pedidos: [],
    pagos: [],
    retornos: [],
    historialRetornos: [],
    vehiculos: [{ id: 1, patente: 'KBLP-42', modelo: 'Furgón 1', capacidad: 20, chofer: 'chofer', activo: true }],
    choferes: [{ username: 'chofer', nombre: 'Pedro Chofer' }],
    turnos: [],
    paradasTurnos: [],
    reportes: [],
    stock: { llenosBodega: 100, vaciosBodega: 20, rotosBodega: 0, rotosEnBodegaDeRotos: 0, transitoLlenos: 0, transitoVacios: 0, bajas: 0 },
    avisos: [],
    auditoria: [],
    inconsistencias: [],
    cuentas: [{ id: 1, nombre: 'Cuenta de prueba A', numero: 'DEMO-001', comprobantes: 3, activa: true }],
    ...extra
  };
}

const pedido = (id: number, extra: Row = {}): Row => ({
  id_pedido: id, id_cliente: 1, id_direccion_entrega: 10, cantidad: 2, entregados: 0, precio_unitario: '3500.00', recargo: '0.00',
  tipo: 'entrega', tipo_producto: 'Bidón 20L', autorizacion: 'LIBRE', nombre_estado: 'Pendiente', pagado: '0',
  nombre: 'Carolina', telefono: '+56987654321', calle: 'Av. Providencia', numero: '1245', comuna: 'Providencia',
  latitud: -33.43, longitud: -70.61, fecha_creacion: '2026-11-16T12:00:00.000Z', ...extra
});
const turno = (id: number, estado: string, extra: Row = {}): Row => ({
  id, fecha: `${HOY}T00:00:00.000Z`, nombre: 'Furgón KBLP-42', chofer: 'chofer', vehiculo_id: 1, estado, patente: 'KBLP-42',
  capacidad: 20, llenos_a_bordo: 0, vacios_a_bordo: 0, ruta_km: null, ruta_min: null, ruta_fuente: null, ...extra
});
const parada = (id: number, turnoId: number, pedidoId: number, estado: string, extra: Row = {}): Row => ({
  id, turno_id: turnoId, pedido_id: pedidoId, cantidad: 2, entregados: 0, rotos: 0, vacios: 0, estado, orden: null,
  ...pedido(pedidoId), ...extra
});

describe('Estado de cada pedido según pago, turno y parada', () => {
  it('sin pago queda por cobrar; pagado y sin turno, por planificar con su recargo en el total', () => {
    const e = mapearEstado(api({
      pedidos: [pedido(1), pedido(2, { pagado: '8500', recargo: '1500.00' })]
    }), HOY);
    expect(e.pedidos.find(p => p.id === '1')?.estado).toBe('pendiente_pago');
    const pagado = e.pedidos.find(p => p.id === '2')!;
    expect(pagado.estado).toBe('pagado');
    expect(pagado.total).toBe(8500);
    expect(pagado.codigo).toBe('PED-2');
  });

  it('un pedido pendiente pasado a Webpay se muestra como Webpay y el aviso queda en la actividad', () => {
    const e = mapearEstado(api({
      pedidos: [pedido(28, { medio_preferido: 'WEBPAY' })],
      pagos: [{ id_pago: 3, id_pedido: 28, medio: 'WEBPAY', estado: 'PENDIENTE', monto: 7000 }],
      auditoria: [{ id: 4, accion: 'Pasar pedido a Webpay', entidad: 28, actor: 'administrativo', fecha: '2026-12-10T15:00:00.000Z', datos: { anterior: 'TRANSFERENCIA' } }]
    }), HOY);
    const pendiente = e.pedidos.find(p => p.id === '28')!;
    expect(pendiente.estado).toBe('pendiente_pago');
    expect(pendiente.medioPago).toBe('webpay');
    expect(e.actividad.map(a => a.texto)).toContain('PED-28 (Carolina) pasa a cobro por Webpay.');
  });

  it('una transferencia confirmada se muestra como transferencia aunque el pedido se haya tomado por Webpay', () => {
    const e = mapearEstado(api({
      pedidos: [pedido(1, { medio_preferido: 'WEBPAY', pagado: '7000' })],
      pagos: [{ id_pago: 9, id_pedido: 1, medio: 'TRANSFERENCIA', estado: 'CONFIRMADO', monto: 7000 }]
    }), HOY);
    const cobrado = e.pedidos.find(p => p.id === '1')!;
    expect(cobrado.estado).toBe('pagado');
    expect(cobrado.medioPago).toBe('transferencia');
  });

  it('sigue a su parada: en bodega, en ruta, ausente y entregado', () => {
    const e = mapearEstado(api({
      pedidos: [pedido(1, { pagado: '7000' }), pedido(2, { pagado: '7000' }), pedido(3, { pagado: '7000' }), pedido(4, { pagado: '7000', entregados: 2 })],
      turnos: [turno(1, 'preparacion', { fecha: '2026-11-17T00:00:00.000Z' }), turno(2, 'en_ruta')],
      paradasTurnos: [
        parada(1, 1, 1, 'planificada'),
        parada(2, 2, 2, 'en_ruta'),
        parada(3, 2, 3, 'ausente'),
        parada(4, 2, 4, 'entregada', { entregados: 2, vacios: 2 })
      ]
    }), HOY);
    const estado = (id: string) => e.pedidos.find(p => p.id === id)!;
    expect(estado('1').estado).toBe('programado');
    expect(estado('1').promesaEntrega).toBe('Programado 17-11');
    expect(estado('2').estado).toBe('en_despacho');
    expect(estado('2').paradaId).toBe('2');
    expect(estado('3').estado).toBe('ausente');
    expect(estado('4').estado).toBe('entregado');
  });

  it('un pedido en un turno de un día pasado que nunca salió vuelve a por planificar', () => {
    const e = mapearEstado(api({
      pedidos: [pedido(1, { pagado: '7000' })],
      turnos: [turno(1, 'preparacion', { fecha: '2026-11-02T00:00:00.000Z' })],
      paradasTurnos: [parada(1, 1, 1, 'planificada')]
    }), HOY);
    expect(e.pedidos[0].estado).toBe('pagado');
    expect(e.pedidos[0].promesaEntrega).toBe('Turno del 02-11 sin salir');
  });

  it('un parcial en ruta muestra lo entregado; al cerrar la ruta el saldo queda por planificar', () => {
    const base = { pedidos: [pedido(1, { pagado: '7000', entregados: 1, nombre_estado: 'Parcial' })] };
    const enRuta = mapearEstado(api({
      ...base,
      turnos: [turno(1, 'en_ruta')],
      paradasTurnos: [parada(1, 1, 1, 'parcial', { entregados: 1, rotos: 1, vacios: 1, aceptacion_parcial: true })]
    }), HOY);
    const p = enRuta.pedidos[0];
    expect(p.estado).toBe('parcial');
    expect(p.cantidadEntregada).toBe(1);
    expect(p.cantidadBidones).toBe(2);

    const cerrado = mapearEstado(api(base), HOY);
    expect(cerrado.pedidos[0].estado).toBe('pagado');
    expect(cerrado.pedidos[0].cantidadBidones).toBe(1);
    expect(cerrado.pedidos[0].pedidoOrigenCodigo).toBe('PED-1');
  });

  it('un cliente con envases no retornados requiere autorización y muestra su deuda', () => {
    const e = mapearEstado(api({
      pedidos: [pedido(1, { autorizacion: 'PENDIENTE', pagado: '7000' })],
      retornos: [{ id: 5, cliente_id: 1, pedido_id: 9, cantidad: 2, fecha: '2026-10-01T10:00:00.000Z', estado: 'no_retornaron', nombre: 'Carolina' }]
    }), HOY);
    expect(e.pedidos[0].requiereAutorizacion).toBe(true);
    expect(e.pedidos[0].deudaEnvasesPendiente).toBe(2);
    expect(e.clientes[0].deudaEnvases).toBe(2);
    expect(e.inventario.noRetornaron30d).toBe(2);
  });
});

describe('Turnos por furgón y día', () => {
  it('omite paradas reprogramadas y usa el orden guardado solo si todas lo tienen', () => {
    const e = mapearEstado(api({
      pedidos: [pedido(1, { pagado: '7000' }), pedido(2, { pagado: '7000' }), pedido(3, { pagado: '7000' })],
      turnos: [turno(1, 'en_ruta', { llenos_a_bordo: 4, vacios_a_bordo: 2 }), turno(2, 'preparacion')],
      paradasTurnos: [
        parada(1, 1, 1, 'en_ruta', { orden: 1 }),
        parada(2, 1, 2, 'reprogramada', { orden: 2 }),
        parada(3, 2, 3, 'planificada')
      ]
    }), HOY);
    const enRuta = e.turnos.find(t => t.id === '1')!;
    expect(enRuta.pedidosIds).toEqual(['1']);
    expect(enRuta.ordenParadas).toEqual(['1']);
    expect(enRuta.botellonesCargados).toBe(6);
    expect(enRuta.choferNombre).toBe('Pedro Chofer');
    expect(enRuta.patente).toBe('KBLP-42');
    expect(e.turnos.find(t => t.id === '2')!.ordenParadas).toBeUndefined();
  });

  it('para el chofer arma las paradas desde la ruta aunque no reciba la lista de pedidos', () => {
    const e = mapearEstado(api({
      clientes: [], direcciones: [], vehiculos: [],
      turnos: [turno(1, 'en_ruta')],
      paradasTurnos: [parada(1, 1, 7, 'en_ruta', { tipo: 'retiro', cantidad: 3 })]
    }), HOY);
    const p = e.paradas['1'][0];
    expect(p.codigo).toBe('RET-7');
    expect(p.tipo).toBe('retiro');
    expect(p.retiroEnvases).toBe(3);
    expect(p.estado).toBe('en_despacho');
  });
});

describe('Inventario, rotos y cuadratura', () => {
  it('separa disponibles, tránsito, pendientes, rotos por clasificar y bajas', () => {
    const e = mapearEstado(api({
      pedidos: [pedido(1)],
      stock: { llenosBodega: 50, vaciosBodega: 10, rotosBodega: 2, rotosEnBodegaDeRotos: 2, transitoLlenos: 3, transitoVacios: 1, bajas: 1 },
      reportes: [
        { id: 1, pedido_id: 1, cantidad: 1, detalle: 'Fisura', fecha: '2026-11-10T10:00:00Z', clasificado: true },
        { id: 2, pedido_id: 1, cantidad: 2, detalle: 'Golpe', fecha: '2026-11-12T10:00:00Z', clasificado: true },
        { id: 3, pedido_id: 1, cantidad: 1, detalle: 'Nuevo', fecha: '2026-11-16T10:00:00Z', clasificado: false }
      ]
    }), HOY);
    expect(e.inventario.enTransito).toBe(4);
    expect(e.inventario.bajasDefinitivas60d).toBe(1);
    const estado = (id: string) => e.roturasBodega.find(r => r.reporteId === id)?.estado;
    expect(estado('1')).toBe('baja_definitiva'); // la baja se aplica al reporte más antiguo
    expect(estado('2')).toBe('pendiente_baja');
    expect(estado('3')).toBe('por_clasificar');
  });

  it('la cuadratura falla si el libro del servidor informa inconsistencias', () => {
    const ok = mapearEstado(api(), HOY);
    expect(auditar(ok, () => 0, () => 0).ok).toBe(true);
    const mal = mapearEstado(api({ inconsistencias: [{ problema: 'SALDO_NEGATIVO', detalle: 'BODEGA/LLENO = -1' }] }), HOY);
    const r = auditar(mal, () => 0, () => 0);
    expect(r.ok).toBe(false);
    expect(r.controles[0].detalle).toContain('saldo negativo');
  });
});

describe('Formatos de bidón (20 L y 10 L)', () => {
  const productos = [
    { id_producto: 1, codigo: 'BIDON', nombre: 'Bidón 20 L', litros: 20, precio: '3500.00', cupos: '1.00', activo: true },
    { id_producto: 2, codigo: 'BIDON_10', nombre: 'Bidón 10 L', litros: 10, precio: '2000.00', cupos: '0.50', activo: true }
  ];

  it('cada pedido lleva su formato, precio y cupos; el cliente recuerda el formato del último pedido', () => {
    const e = mapearEstado(api({
      productos,
      pedidos: [pedido(1, { id_producto: 2, litros: 10, cupos: '0.50', precio_unitario: '2000.00', tipo_producto: 'Bidón 10 L', cantidad: 4 })]
    }), HOY);
    const p = e.pedidos[0];
    expect(p.litros).toBe(10);
    expect(p.cupos).toBe(0.5);
    expect(p.productoId).toBe('2');
    expect(p.total).toBe(8000);
    expect(e.clientes[0].ultimoPedido?.productoId).toBe('2');
    expect(e.productos.map(x => [x.litros, x.precio, x.cupos])).toEqual([[20, 3500, 1], [10, 2000, 0.5]]);
  });

  it('pedidos sin formato del servidor se muestran como 20 L de un cupo', () => {
    const p = mapearEstado(api({ pedidos: [pedido(1)] }), HOY).pedidos[0];
    expect([p.litros, p.cupos]).toEqual([20, 1]);
  });

  it('stock y cupos a bordo por formato', () => {
    const e = mapearEstado(api({
      productos,
      stockFormatos: [{ id_producto: 2, llenosBodega: 30, vaciosBodega: 4, rotosBodega: 1, rotosEnBodegaDeRotos: 1, transitoLlenos: 6, transitoVacios: 0 }],
      turnos: [turno(1, 'en_ruta', { llenos_a_bordo: 6, cupos_a_bordo: '3.00' })]
    }), HOY);
    expect(e.stockFormatos[0]).toMatchObject({ productoId: '2', llenosBodega: 30, rotosEnBodegaDeRotos: 1 });
    expect(e.turnos[0].cuposABordo).toBe(3);
  });
});

describe('Acciones del panel llaman a la API', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('20 L y 10 L en el mismo formulario crean dos pedidos y el delivery se cobra una vez', async () => {
    const llamadas: { url: string; body: Row }[] = [];
    let siguiente = 40;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      llamadas.push({ url, body });
      const datos = url.endsWith('/state') ? api() : url.endsWith('/orders') ? { id_pedido: siguiente++ } : { ok: true };
      return { ok: true, status: 200, json: async () => datos } as Response;
    }));
    const { appStore } = await import('./useAppStore');
    await appStore.recargar();
    const pedidos = await appStore.crearPedidos({
      clienteId: '1', nombre: 'Carolina', telefono: '+56987654321', direccion: 'Av. Providencia 1245', comuna: 'Providencia',
      lineas: [{ productoId: '1', cantidad: 3 }, { productoId: '2', cantidad: 4 }, { productoId: '3', cantidad: 0 }],
      medioPago: 'webpay'
    });
    const ordenes = llamadas.filter(l => l.url === '/api/orders').map(l => l.body);
    expect(ordenes).toEqual([
      expect.objectContaining({ cantidad: 3, id_producto: 1, con_recargo: true }),
      expect.objectContaining({ cantidad: 4, id_producto: 2, con_recargo: false })
    ]);
    expect(pedidos.map(p => p.codigo)).toEqual(['PED-40', 'PED-41']);
    await expect(appStore.crearPedidos({
      clienteId: '1', nombre: 'Carolina', telefono: '+56987654321', direccion: 'Av. Providencia 1245', comuna: 'Providencia',
      lineas: [{ productoId: '1', cantidad: 7.5 }], medioPago: 'webpay'
    })).rejects.toThrow('enteros');
  });

  it('embotellación y cambio de precio van por formato', async () => {
    const llamadas: { url: string; method: string; body: unknown }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      llamadas.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : undefined });
      const datos = url.endsWith('/state') ? api() : { ok: true };
      return { ok: true, status: 200, json: async () => datos } as Response;
    }));
    const { appStore } = await import('./useAppStore');
    await appStore.sanitizarYRecargar(5, '2');
    expect(llamadas[0]).toMatchObject({ url: '/api/inventory/0/fill', method: 'POST', body: { cantidad: 5, id_producto: 2 } });
    await appStore.actualizarFormato('2', { precio: 2200, cupos: 0.5 });
    expect(llamadas.find(l => l.url === '/api/products/2')).toEqual({ url: '/api/products/2', method: 'PATCH', body: { precio: 2200, cupos: 0.5 } });
  });

  it('planificar envía furgón y día al endpoint del pedido y rechaza días pasados', async () => {
    const llamadas: { url: string; method: string; body: unknown }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      llamadas.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : undefined });
      const datos = url.endsWith('/state') ? api() : { ok: true };
      return { ok: true, status: 200, json: async () => datos } as Response;
    }));
    const { appStore } = await import('./useAppStore');
    const { hoyISO } = await import('../utils/formato');
    await appStore.asignarPedido('5', '1', hoyISO());
    expect(llamadas[0]).toEqual({ url: '/api/orders/5/plan', method: 'POST', body: { vehiculo_id: 1, fecha: hoyISO() } });
    expect(llamadas.some(l => l.url === '/api/state')).toBe(true);
    await expect(appStore.asignarPedido('5', '1', '2020-01-01')).rejects.toThrow('ya pasó');
  });

  it('pide el link de Webpay de un pedido tomado por transferencia', async () => {
    const llamadas: { url: string; method: string }[] = [];
    const enlace = `http://127.0.0.1/pago/${'ab'.repeat(32)}`;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      llamadas.push({ url: String(url), method: init.method ?? 'GET' });
      const datos = String(url).endsWith('/webpay')
        ? { enlace, id_pago: 3, monto: 7000, reutilizado: false }
        : api({ pedidos: [pedido(28, { medio_preferido: 'WEBPAY' })] });
      return { ok: true, status: 200, json: async () => datos } as Response;
    }));
    const { appStore } = await import('./useAppStore');
    const link = await appStore.crearLinkWebpay('28');
    expect(llamadas[0]).toEqual({ url: '/api/payments/28/webpay', method: 'POST' });
    expect(link.enlace).toBe(enlace);
    expect(appStore.state.pedidos.find(p => p.id === '28')?.medioPago).toBe('webpay');
    expect(appStore.state.pedidos.find(p => p.id === '28')?.estado).toBe('pendiente_pago');
  });

  it('muestra el motivo del rechazo del servidor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 409, json: async () => ({ error: 'Furgón 1 ya lleva 20/20 el 16-11: no caben 2 más.' })
    }) as Response));
    const { appStore } = await import('./useAppStore');
    await expect(appStore.desasignarPedido('5')).rejects.toThrow('no caben 2 más');
  });

  it('al no poder planificar hoy muestra el motivo del servidor y no un cupo genérico', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).endsWith('/state')) return { ok: true, status: 200, json: async () => api() } as Response;
      return {
        ok: false, status: 409,
        json: async () => ({ error: 'PED-5 requiere autorización del administrativo (cliente con envases no retornados).' })
      } as Response;
    }));
    const { appStore } = await import('./useAppStore');
    await appStore.recargar();
    try {
      await appStore.asignarPedidoADespacho('5');
      expect.fail('debía rechazar el pedido');
    } catch (err) {
      expect((err as Error).message).toMatch(/autorización del administrativo/);
      expect((err as Error).message).not.toMatch(/cupo/i);
    }
  });
});

describe('Turno vigente del furgón (app del chofer y tarjeta de hoy)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('una ruta de otro día sin cerrar manda y lo planificado para hoy queda como siguiente', async () => {
    const { hoyISO } = await import('../utils/formato');
    const hoy = hoyISO();
    const ayer = hoyISO(new Date(Date.now() - 86400000));
    const estado = api({
      turnos: [turno(1, 'en_ruta', { fecha: `${ayer}T00:00:00.000Z` }), turno(2, 'preparacion', { fecha: `${hoy}T00:00:00.000Z` })],
      paradasTurnos: [parada(1, 1, 1, 'en_ruta'), parada(2, 2, 2, 'planificada', { cantidad: 4 }), parada(3, 2, 3, 'planificada')]
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => estado }) as Response));
    const { appStore } = await import('./useAppStore');
    await appStore.recargar();
    const { actual, siguiente } = appStore.turnoVigente('1');
    expect(actual?.id).toBe('1');
    expect(siguiente?.id).toBe('2');
    expect(appStore.cargaPlanificada(siguiente!)).toBe(6);

    // Cerrada la ruta anterior, el chofer ve directamente la carga de hoy
    estado.turnos[0].estado = 'finalizado';
    await appStore.recargar();
    expect(appStore.turnoVigente('1')).toEqual({ actual: expect.objectContaining({ id: '2' }), siguiente: undefined });
  });
});
