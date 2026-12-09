<template>
  <div class="view-stack">
    <p class="data-note">
      <Info :size="14" /> Indicadores calculados solo con pedidos, entregas e inventario registrados. El mapa de seguimiento es
      una simulación y no alimenta estas cifras.
    </p>

    <!-- Caja: cobrado hoy, por cobrar, medio de pago y mes -->
    <div class="kpi-grid">
      <RouterLink to="/pedidos" class="card kpi">
        <span class="kpi-label"><Banknote :size="15" /> Recaudado hoy</span>
        <span class="kpi-value kpi-money">{{ formatCLP(caja.hoy.monto) }}</span>
        <span class="kpi-sub">{{ pedidosPagados(caja.hoy.cantidad) }}</span>
      </RouterLink>

      <RouterLink to="/pedidos" class="card kpi" :class="{ 'kpi-alert': caja.porCobrar.cantidad > 0 }">
        <span class="kpi-label"><HandCoins :size="15" /> Por cobrar</span>
        <span class="kpi-value kpi-money">{{ formatCLP(caja.porCobrar.monto) }}</span>
        <span class="kpi-sub">{{ pedidosPendientes(caja.porCobrar.cantidad) }}</span>
      </RouterLink>

      <RouterLink to="/pedidos" class="card kpi">
        <span class="kpi-label"><CreditCard :size="15" /> Recaudado por medio de pago</span>
        <div class="kpi-medios">
          <div class="kpi-medio">
            <span class="kpi-value kpi-money">{{ formatCLP(caja.medios.webpay) }}</span>
            <span class="kpi-sub">Webpay</span>
          </div>
          <div class="kpi-medio">
            <span class="kpi-value kpi-money">{{ formatCLP(caja.medios.transferencia) }}</span>
            <span class="kpi-sub">Transferencia</span>
          </div>
        </div>
      </RouterLink>

      <RouterLink to="/pedidos" class="card kpi">
        <span class="kpi-label"><CalendarRange :size="15" /> Recaudado del mes</span>
        <span class="kpi-value kpi-money">{{ formatCLP(caja.mes.monto) }}</span>
        <span class="kpi-sub">Ticket promedio {{ formatCLP(caja.mes.ticketPromedio) }} · {{ pedidosPagados(caja.mes.cantidad) }}</span>
      </RouterLink>
    </div>

    <!-- KPIs del día (PBI 74) -->
    <div class="kpi-grid">
      <RouterLink to="/pedidos" class="card kpi">
        <span class="kpi-label"><ClipboardList :size="15" /> Pedidos del día</span>
        <span class="kpi-value">{{ pedidosHoy.length }}</span>
        <span class="kpi-sub">{{ formatCLP(ventasHoy) }} pagados · {{ porCobrarHoy }} por cobrar</span>
      </RouterLink>

      <RouterLink to="/despacho" class="card kpi">
        <span class="kpi-label"><PackageCheck :size="15" /> Entregas del turno</span>
        <span class="kpi-value">{{ entregadas }}<span class="kpi-of">/ {{ paradas.length }}</span></span>
        <div class="kpi-bar"><div class="kpi-fill" :style="{ width: `${pctEntregas}%` }"></div></div>
        <span class="kpi-sub">{{ porVisitar }} por visitar · {{ ausentes }} ausente(s)</span>
      </RouterLink>

      <RouterLink to="/despacho" class="card kpi" :class="{ 'kpi-alert': totalPendientes > 0 }">
        <span class="kpi-label"><Clock :size="15" /> Pendientes</span>
        <span class="kpi-value">{{ totalPendientes }}</span>
        <span class="kpi-sub">{{ porCobrar }} por cobrar · {{ porAsignar }} por asignar · {{ ausentes }} ausencias</span>
      </RouterLink>

      <RouterLink to="/inventario" class="card kpi">
        <span class="kpi-label"><Warehouse :size="15" /> Stock disponible</span>
        <span class="kpi-value">{{ inv.llenosCentral }}<span class="kpi-of">/ {{ appStore.totalStockContinuo.value }}</span></span>
        <span class="kpi-sub">Llenos disponibles sobre stock total físico</span>
      </RouterLink>
    </div>

    <!-- Pedidos que entran a la plataforma (WhatsApp, panel), del más reciente al más antiguo -->
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Pedidos recibidos</h2>
          <p class="card-sub">{{ resumenRecibidos }}</p>
        </div>
        <div class="toolbar-actions">
          <div class="seg" role="group" aria-label="Periodo de pedidos recibidos">
            <button v-for="o in PERIODOS" :key="o.valor" :class="['seg-btn', { on: periodo === o.valor }]"
              :aria-pressed="periodo === o.valor" @click="periodo = o.valor">{{ o.texto }}</button>
          </div>
          <RouterLink to="/pedidos" class="btn btn-secondary btn-sm">Ver pedidos</RouterLink>
        </div>
      </div>

      <!-- Pedidos por día de la semana: cada barra es un día -->
      <div class="week-bars" role="list" aria-label="Pedidos recibidos por día, últimos 7 días">
        <button v-for="d in porDia" :key="d.fecha" role="listitem"
          :class="['week-bar', { today: d.esHoy, selected: diaSeleccionado === d.fecha }]"
          :aria-label="`${d.titulo}: ${d.pedidos} pedidos, ${d.bidones} bidones`"
          @click="diaSeleccionado = diaSeleccionado === d.fecha ? '' : d.fecha">
          <span class="bar-n font-mono">{{ d.pedidos }}</span>
          <span class="bar-track"><span class="bar-fill" :style="{ height: `${d.alto}%` }"></span></span>
          <span class="bar-day">{{ d.titulo }}</span>
          <span class="bar-sub font-mono">{{ d.bidones }} bid.</span>
        </button>
      </div>

      <div v-if="recibidos.length === 0" class="empty-box">
        {{ diaSeleccionado ? 'Ese día no entraron pedidos.' : 'Aún no entran pedidos en este periodo.' }}
      </div>
      <div v-else class="table-wrap">
        <table class="orders-table">
          <thead>
            <tr><th>Ingreso</th><th>Pedido</th><th>Cliente</th><th class="num">Bidones</th><th class="num">Total</th><th>Estado</th><th>Entrega</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in recibidosVisibles" :key="p.id">
              <td class="font-mono text-sm">{{ ingreso(p.fechaCreacion) }}</td>
              <td class="font-mono font-bold">{{ p.codigo }}</td>
              <td>
                <span class="font-bold">{{ p.clienteNombre }}</span>
                <span class="text-xs text-muted cell-sub">{{ p.comuna }}</span>
              </td>
              <td class="num font-mono">{{ p.cantidadBidones }}</td>
              <td class="num font-mono">{{ formatCLP(p.total) }}</td>
              <td><span :class="['badge', getBadgeClass(p.estado)]">{{ formatEstado(p.estado) }}</span></td>
              <td class="text-sm">{{ entrega(p) }}</td>
            </tr>
          </tbody>
        </table>
        <button v-if="recibidos.length > limite" class="btn btn-secondary btn-sm more-btn" @click="limite += 15">
          Mostrar más ({{ recibidos.length - limite }} restantes)
        </button>
      </div>
    </section>

    <div class="two-col">
      <!-- Avance de la ruta -->
      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Avance de la ruta</h2>
            <p class="card-sub">{{ resumenFurgones }}</p>
          </div>
          <RouterLink to="/seguimiento" class="btn btn-secondary btn-sm"><MapPinned :size="14" /> Mapa</RouterLink>
        </div>
        <div v-if="paradas.length === 0" class="empty-box">No hay paradas planificadas para hoy.</div>
        <ol v-else class="route-steps">
          <li v-for="(p, idx) in paradas" :key="p.id" :class="['route-step', `is-${p.estado}`]">
            <span class="step-dot">{{ idx + 1 }}</span>
            <div class="step-body">
              <span class="font-bold">{{ p.clienteNombre }}</span>
              <span class="text-xs text-muted">{{ p.direccion }}, {{ p.comuna }}</span>
            </div>
            <span :class="['badge', getBadgeStopClass(p.estado)]">{{ formatEstadoStop(p.estado) }}</span>
          </li>
        </ol>
      </section>

      <!-- Desglose de pendientes -->
      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">Qué requiere atención</h2>
            <p class="card-sub">Desglose de pendientes operativos.</p>
          </div>
        </div>
        <div class="list-rows">
          <RouterLink to="/pedidos" class="list-row link-row">
            <span>Pedidos por cobrar</span><strong class="font-mono">{{ porCobrar }}</strong>
          </RouterLink>
          <RouterLink to="/despacho" class="list-row link-row">
            <span>Pagados sin asignar a ruta</span><strong class="font-mono">{{ porAsignar }}</strong>
          </RouterLink>
          <RouterLink to="/despacho" class="list-row link-row">
            <span>Ausencias a reprogramar</span><strong class="font-mono">{{ ausentes }}</strong>
          </RouterLink>
          <RouterLink to="/inventario" class="list-row link-row">
            <span>Envases pendientes de devolución</span><strong class="font-mono">{{ inv.pendientesDevolucion }}</strong>
          </RouterLink>
          <RouterLink to="/inventario" class="list-row link-row" :class="{ 'row-danger': inv.noRetornaron30d > 0 }">
            <span>No retornados (30+ días)</span><strong class="font-mono">{{ inv.noRetornaron30d }}</strong>
          </RouterLink>
          <RouterLink to="/inventario" class="list-row link-row" :class="{ 'row-danger': inv.rotosBodega > 0 }">
            <span>Rotos esperando baja</span><strong class="font-mono">{{ inv.rotosBodega }}</strong>
          </RouterLink>
        </div>
      </section>
    </div>

    <!-- Actividad en vivo: lo que registran el panel y el chofer -->
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Actividad del día</h2>
          <p class="card-sub">Se actualiza al instante cuando el chofer registra algo en su app.</p>
        </div>
      </div>
      <div v-if="actividad.length === 0" class="empty-box">Aún no hay movimientos registrados.</div>
      <ul v-else class="feed">
        <li v-for="a in actividad" :key="a.id" :class="['feed-item', `is-${a.tipo}`]">
          <span class="feed-dot"></span>
          <span class="feed-text">{{ a.texto }}</span>
          <span class="feed-meta">{{ a.origen === 'chofer' ? 'Chofer' : 'Panel' }} · {{ a.fecha.slice(11) }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Banknote, CalendarRange, ClipboardList, Clock, CreditCard, HandCoins, Info, MapPinned, PackageCheck, Warehouse } from 'lucide-vue-next';
import { appStore } from '../../store/useAppStore';
import { resumenCaja } from '../../utils/caja';
import { formatCLP, formatEstado, formatEstadoStop, getBadgeClass, getBadgeStopClass, hoyISO } from '../../utils/formato';
import type { Pedido } from '../../types';

const inv = computed(() => appStore.state.inventario);
const actividad = computed(() => appStore.state.actividad.slice(0, 12));
const paradas = computed(() => appStore.paradasDeHoy.value);
// Una línea por furgón con turno hoy: chofer, estado y lo que lleva a bordo
const resumenFurgones = computed(() => {
  const turnos = appStore.turnosDeHoy.value;
  if (!turnos.length) return 'Sin furgones planificados hoy';
  const estado = { preparacion: 'en bodega', en_ruta: 'en ruta', finalizado: 'ruta cerrada' } as const;
  return turnos.map(t => `${t.choferNombre}: ${estado[t.estado]}${t.estado === 'en_ruta' ? ` (${t.botellonesCargados} a bordo)` : ''}`).join(' · ');
});

// Ventas del día: los retiros de envases no son pedidos de venta.
// El monto pagado sale de la misma caja que la fila de arriba.
const caja = computed(() => resumenCaja(appStore.state.pedidos, hoyISO()));
const pedidosHoy = computed(() => appStore.state.pedidos.filter(p => p.tipo !== 'retiro' && p.fechaCreacion.startsWith(hoyISO())));
const ventasHoy = computed(() => caja.value.hoy.monto);
const porCobrarHoy = computed(() => pedidosHoy.value.filter(p => p.estado === 'pendiente_pago').length);

function pedidosPagados(n: number) {
  return n === 1 ? '1 pedido pagado' : `${n} pedidos pagados`;
}

function pedidosPendientes(n: number) {
  return n === 1 ? '1 pedido pendiente de pago' : `${n} pedidos pendientes de pago`;
}

const entregadas = computed(() => paradas.value.filter(p => p.estado === 'entregado' || p.estado === 'parcial').length);
const porVisitar = computed(() => paradas.value.filter(p => p.estado === 'en_despacho' || p.estado === 'programado').length);
const ausentes = computed(() => appStore.state.pedidos.filter(p => p.estado === 'ausente').length);
const pctEntregas = computed(() => (paradas.value.length ? (entregadas.value / paradas.value.length) * 100 : 0));

const porCobrar = computed(() => appStore.state.pedidos.filter(p => p.estado === 'pendiente_pago').length);
const porAsignar = computed(() => appStore.state.pedidos.filter(p => p.estado === 'pagado').length);
const totalPendientes = computed(() => porCobrar.value + porAsignar.value + ausentes.value);

// ---------------------------------------------------------------------------
// Pedidos recibidos (los retiros de envases no son pedidos de venta)
// ---------------------------------------------------------------------------
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const PERIODOS = [
  { valor: 'hoy', texto: 'Hoy' },
  { valor: 'semana', texto: '7 días' },
  { valor: 'todos', texto: 'Todos' }
] as const;
const periodo = ref<(typeof PERIODOS)[number]['valor']>('semana');
const diaSeleccionado = ref('');
const limite = ref(15);
watch([periodo, diaSeleccionado], () => { limite.value = 15; });
watch(periodo, () => { diaSeleccionado.value = ''; });

const ventas = computed(() => appStore.state.pedidos
  .filter(p => p.tipo !== 'retiro')
  .slice()
  .sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion)));

function haceDias(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return hoyISO(d);
}

const recibidos = computed(() => {
  if (diaSeleccionado.value) return ventas.value.filter(p => p.fechaCreacion.startsWith(diaSeleccionado.value));
  if (periodo.value === 'hoy') return ventas.value.filter(p => p.fechaCreacion.startsWith(hoyISO()));
  if (periodo.value === 'semana') return ventas.value.filter(p => p.fechaCreacion.slice(0, 10) >= haceDias(6));
  return ventas.value;
});
const recibidosVisibles = computed(() => recibidos.value.slice(0, limite.value));

const resumenRecibidos = computed(() => {
  const n = recibidos.value.length;
  const bidones = recibidos.value.reduce((acc, p) => acc + p.cantidadBidones, 0);
  const monto = recibidos.value
    .filter(p => p.estado !== 'pendiente_pago' && p.estado !== 'cancelado')
    .reduce((acc, p) => acc + p.total, 0);
  return `${n} pedido${n === 1 ? '' : 's'} · ${bidones} bidones · ${formatCLP(monto)} pagados`;
});

// Últimos 7 días, de más antiguo a hoy
const porDia = computed(() => {
  const dias = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const fecha = hoyISO(d);
    const delDia = ventas.value.filter(p => p.fechaCreacion.startsWith(fecha));
    return {
      fecha,
      esHoy: i === 6,
      titulo: i === 6 ? 'Hoy' : `${DIAS[d.getDay()]} ${fecha.slice(8, 10)}`,
      pedidos: delDia.length,
      bidones: delDia.reduce((acc, p) => acc + p.cantidadBidones, 0)
    };
  });
  const max = Math.max(1, ...dias.map(d => d.pedidos));
  return dias.map(d => ({ ...d, alto: (d.pedidos / max) * 100 }));
});

// "18-11 09:42"; hoy solo la hora
function ingreso(fecha: string) {
  if (!fecha) return '—';
  return fecha.startsWith(hoyISO()) ? fecha.slice(11) : `${fecha.slice(8, 10)}-${fecha.slice(5, 7)} ${fecha.slice(11)}`;
}

// Furgón y día en que se entrega (o lo que falta para planificarlo)
function entrega(p: Pedido) {
  const turno = appStore.turnoDePedido(p.id);
  if (turno) {
    const furgon = appStore.vehiculo(turno.vehiculoId)?.modelo.replace(/\s*\(.*\)$/, '') ?? turno.choferNombre;
    const dia = turno.fecha === hoyISO() ? 'hoy' : `${turno.fecha.slice(8, 10)}-${turno.fecha.slice(5, 7)}`;
    return `${furgon} · ${dia}`;
  }
  if (p.estado === 'pendiente_pago') return 'Espera pago';
  if (p.estado === 'pagado') return 'Por planificar';
  if (p.estado === 'cancelado') return '—';
  return 'Cerrado';
}
</script>

<style scoped>
.data-note {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.8rem;
  color: var(--zun-gris);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
}

.kpi {
  display: flex;
  flex-direction: column;
  gap: 10px;
  text-decoration: none;
  color: inherit;
}

.kpi:hover {
  border-color: var(--acento);
  box-shadow: 3px 3px 0 var(--acento);
  transform: translate(-2px, -2px);
}

.kpi-alert {
  border-color: rgba(245, 158, 11, 0.5);
  background: var(--zun-ambar-light);
}

.kpi-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--zun-gris);
}

.kpi-value {
  font-family: var(--font-mono);
  font-size: 2.4rem;
  font-weight: 800;
  line-height: 1;
  color: var(--zun-negro);
}

.kpi-money {
  font-size: clamp(1.15rem, 1.5vw + 0.65rem, 1.85rem);
  letter-spacing: -0.03em;
  overflow-wrap: anywhere;
}

.kpi-medios {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.kpi-medio {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.kpi-medios .kpi-money {
  font-size: clamp(1rem, 1.1vw + 0.55rem, 1.45rem);
}

.kpi-of {
  font-size: 1rem;
  font-weight: 500;
  color: var(--zun-gris);
  margin-left: 6px;
}

.kpi-sub {
  font-size: 0.8rem;
  color: var(--zun-gris);
}

.kpi-bar {
  height: 6px;
  background: var(--zun-border);
  border-radius: 9999px;
  overflow: hidden;
}

.kpi-fill {
  height: 100%;
  background: var(--zun-verde);
  transition: width 0.3s;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.seg {
  display: inline-flex;
  border: 1px solid var(--zun-border);
  border-radius: var(--radius-pill);
  overflow: hidden;
}

.seg-btn {
  border: 0;
  background: transparent;
  padding: 6px 12px;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--zun-gris-dark);
  cursor: pointer;
}

.seg-btn.on {
  background: var(--am-petroleo);
  color: #fff;
}

.week-bars {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
  margin: 4px 0 16px;
}

.week-bar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 4px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  font: inherit;
  cursor: pointer;
}

.week-bar:hover,
.week-bar.selected {
  border-color: var(--zun-border);
  background: var(--zun-gris-light);
}

.bar-n {
  font-weight: 800;
  font-size: 0.95rem;
}

.bar-track {
  width: 100%;
  max-width: 44px;
  height: 72px;
  display: flex;
  align-items: flex-end;
  border-radius: 6px;
  background: var(--zun-gris-light);
  overflow: hidden;
}

.bar-fill {
  width: 100%;
  min-height: 2px;
  background: var(--am-turquesa);
  border-radius: 6px 6px 0 0;
  transition: height 0.4s ease;
}

.week-bar.today .bar-fill {
  background: var(--am-petroleo);
}

.bar-day {
  font-size: 0.78rem;
  font-weight: 700;
}

.bar-sub {
  font-size: 0.68rem;
  color: var(--zun-gris);
}

.table-wrap {
  overflow-x: auto;
}

.orders-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.86rem;
}

.orders-table th {
  text-align: left;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--zun-gris);
  padding: 8px 10px;
  border-bottom: 1px solid var(--zun-border);
  white-space: nowrap;
}

.orders-table td {
  padding: 10px;
  border-bottom: 1px solid var(--zun-border);
  vertical-align: middle;
}

.orders-table .num {
  text-align: right;
}

.cell-sub {
  display: block;
}

.more-btn {
  margin-top: 12px;
}

@media (max-width: 640px) {
  .week-bars { gap: 4px; }
  .bar-sub { display: none; }
}

.two-col {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.route-steps {
  list-style: none;
  display: flex;
  flex-direction: column;
}

.route-step {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 0;
  border-bottom: 1px solid var(--zun-border);
}

.route-step:last-child {
  border-bottom: none;
}

.step-dot {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid var(--zun-negro);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 700;
  flex-shrink: 0;
}

.route-step.is-entregado .step-dot,
.route-step.is-parcial .step-dot {
  background: var(--zun-verde);
  border-color: var(--zun-verde);
  color: #ffffff;
}

.route-step.is-ausente .step-dot {
  border-color: var(--zun-rojo);
  color: var(--zun-rojo);
}

.step-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.link-row {
  text-decoration: none;
  color: var(--zun-text);
  font-size: 0.88rem;
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.link-row:hover {
  border-color: var(--acento);
  background: var(--zun-blanco);
}

.row-danger {
  background: var(--zun-rojo-light);
  border-color: rgba(255, 38, 42, 0.3);
}

.feed {
  list-style: none;
  display: flex;
  flex-direction: column;
}

.feed-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--zun-border);
  font-size: 0.86rem;
}

.feed-item:last-child {
  border-bottom: none;
}

.feed-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--zun-gris-light);
  flex-shrink: 0;
}

.feed-item.is-exito .feed-dot { background: var(--zun-verde); }
.feed-item.is-alerta .feed-dot { background: #eab308; }
.feed-item.is-error .feed-dot { background: var(--zun-rojo); }

.feed-text {
  flex: 1;
}

.feed-meta {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--zun-gris);
  white-space: nowrap;
}

@media (max-width: 1000px) {
  .two-col {
    grid-template-columns: 1fr;
  }
}
</style>
