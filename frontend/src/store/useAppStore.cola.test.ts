import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Row } from '../services/api';

const { cola } = vi.hoisted(() => ({ cola: [] as { id: string; username: string; path: string; body: Row }[] }));

vi.mock('../services/offline', () => ({
  queue: {
    add: async (item: { id: string; username: string; path: string; body: Row }) => {
      const i = cola.findIndex((x) => x.id === item.id);
      if (i >= 0) cola[i] = item;
      else cola.push(item);
    },
    all: async () => cola.map((item) => ({ ...item, body: { ...item.body } })),
    remove: async (id: string) => {
      const i = cola.findIndex((x) => x.id === id);
      if (i >= 0) cola.splice(i, 1);
    },
    clear: async () => {
      cola.length = 0;
    }
  }
}));

const memoria = new Map<string, string>();

function estadoRuta(): Row {
  return {
    clientes: [{ id_cliente: 1, nombre: 'Carolina', telefono: '+56987654321', activo: true }],
    direcciones: [{ id_direccion: 10, id_cliente: 1, calle: 'Av. Providencia', numero: '1245', comuna: 'Providencia', latitud: -33.43, longitud: -70.61, activo: true }],
    pedidos: [{
      id_pedido: 7, id_cliente: 1, id_direccion_entrega: 10, cantidad: 2, entregados: 0, precio_unitario: '3500.00', recargo: '0.00',
      tipo: 'entrega', tipo_producto: 'Bidón 20L', autorizacion: 'LIBRE', nombre_estado: 'Pagado', pagado: '7000',
      nombre: 'Carolina', telefono: '+56987654321', calle: 'Av. Providencia', numero: '1245', comuna: 'Providencia',
      latitud: -33.43, longitud: -70.61, fecha_creacion: '2026-12-10T12:00:00.000Z'
    }],
    pagos: [], retornos: [], historialRetornos: [],
    vehiculos: [{ id: 1, patente: 'KBLP-42', modelo: 'Furgón 1', capacidad: 20, chofer: 'chofer', activo: true }],
    choferes: [{ username: 'chofer', nombre: 'Pedro Chofer' }],
    turnos: [{
      id: 1, fecha: '2026-12-10T00:00:00.000Z', nombre: 'Furgón KBLP-42', chofer: 'chofer', vehiculo_id: 1, estado: 'en_ruta',
      patente: 'KBLP-42', capacidad: 20, llenos_a_bordo: 2, vacios_a_bordo: 0, ruta_km: null, ruta_min: null, ruta_fuente: null
    }],
    paradasTurnos: [{
      id: 4, turno_id: 1, pedido_id: 7, cantidad: 2, entregados: 0, rotos: 0, vacios: 0, estado: 'en_ruta', orden: 1,
      id_pedido: 7, id_cliente: 1, nombre: 'Carolina', telefono: '+56987654321', calle: 'Av. Providencia', numero: '1245',
      comuna: 'Providencia', tipo: 'entrega', precio_unitario: '3500.00', recargo: '0.00', pagado: '7000'
    }],
    reportes: [], stock: { llenosBodega: 10, vaciosBodega: 0, rotosBodega: 0, rotosEnBodegaDeRotos: 0, transitoLlenos: 2, transitoVacios: 0, bajas: 0 },
    avisos: [], auditoria: [], inconsistencias: [], cuentas: []
  };
}

function http(status: number, data: Row) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

describe('Sincronización de la cola del chofer', () => {
  let entregas: Row[];
  let fallo: { status: number; error: string } | null;
  let appStore: typeof import('./useAppStore').appStore;

  beforeEach(async () => {
    cola.length = 0;
    memoria.clear();
    entregas = [];
    fallo = null;
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => memoria.set(k, v),
      removeItem: (k: string) => memoria.delete(k),
      clear: () => memoria.clear()
    });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (String(url).includes('/stops/') && init?.method === 'POST') {
        entregas.push(body);
        if (fallo) return http(fallo.status, { error: fallo.error });
        return http(200, { ok: true });
      }
      return http(200, estadoRuta());
    }));
    ({ appStore } = await import('./useAppStore'));
    appStore.detener();
    appStore.state.modoOffline = false;
    await appStore.iniciar('chofer');
    await appStore.cambiarModoOffline(true);
    await appStore.confirmarEntregaChofer('7');
    expect(appStore.state.pendientesSincronizar).toBe(1);
    expect(cola).toHaveLength(1);
  });

  async function reintentar() {
    await appStore.cambiarModoOffline(false);
  }

  it('no bota la entrega ante 401 y la reenvía con el mismo evento al volver a entrar', async () => {
    const evento = cola[0].body.evento;
    fallo = { status: 401, error: 'Inicia sesión para continuar' };
    await reintentar();
    expect(appStore.state.pendientesSincronizar).toBe(1);
    expect(cola).toHaveLength(1);
    expect(appStore.state.sesionVencida).toBe(true);
    expect(appStore.state.rechazadas).toHaveLength(0);
    expect(JSON.parse(memoria.get('pi_cola_sesion_vencida') ?? '{}')).toMatchObject({ username: 'chofer', cantidad: 1 });

    appStore.detener();
    appStore.state.modoOffline = false;
    expect(cola).toHaveLength(1);
    fallo = null;
    await appStore.iniciar('chofer');
    expect(appStore.state.pendientesSincronizar).toBe(0);
    expect(cola).toHaveLength(0);
    expect(entregas.filter((b) => b.evento === evento)).toHaveLength(2);
    expect(appStore.state.sesionVencida).toBe(false);
  });

  it('conserva la cola ante 403 de sesión, 429, 500 y un corte de red', async () => {
    for (const error of [
      { status: 403, error: 'Inicia sesión para continuar' },
      { status: 429, error: 'Espera un minuto antes de volver a intentar' },
      { status: 500, error: 'No se pudo completar la operación' },
      { status: 503, error: 'No disponible' }
    ]) {
      fallo = error;
      const antes = entregas.length;
      appStore.detener();
      appStore.state.modoOffline = false;
      await appStore.iniciar('chofer');
      expect(cola, error.error).toHaveLength(1);
      expect(appStore.state.pendientesSincronizar).toBe(1);
      expect(entregas.length, error.error).toBe(antes + 1);
      expect(appStore.state.rechazadas).toHaveLength(0);
    }
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }));
    appStore.detener();
    appStore.state.modoOffline = false;
    await appStore.iniciar('chofer');
    expect(cola).toHaveLength(1);
    expect(appStore.state.rechazadas).toHaveLength(0);
  });

  it('deja el 409 y el 422 en rechazadas y no los reenvía', async () => {
    fallo = { status: 409, error: 'Parada ya resuelta o turno no iniciado' };
    await reintentar();
    expect(cola).toHaveLength(0);
    expect(appStore.state.pendientesSincronizar).toBe(0);
    expect(appStore.state.rechazadas.map((r) => r.mensaje)).toEqual(['Parada ya resuelta o turno no iniciado']);
    expect(JSON.parse(memoria.get('pi_cola_rechazadas') ?? '[]')).toHaveLength(1);

    appStore.detener();
    appStore.state.modoOffline = false;
    await appStore.iniciar('chofer');
    expect(appStore.state.rechazadas).toHaveLength(1);
    const enviadas = entregas.length;
    await appStore.sincronizarPendientes();
    expect(entregas.length).toBe(enviadas);

    await appStore.cambiarModoOffline(true);
    await appStore.confirmarEntregaChofer('7');
    fallo = { status: 422, error: 'Cantidades superiores a la carga' };
    await reintentar();
    expect(appStore.state.rechazadas.map((r) => r.mensaje)).toContain('Cantidades superiores a la carga');
    appStore.descartarRechazada(appStore.state.rechazadas[0].id);
    expect(appStore.state.rechazadas.length).toBeLessThan(2);
  });
});
