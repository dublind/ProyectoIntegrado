<template>
  <div class="view-stack">
    <div class="view-toolbar">
      <p class="text-sm text-muted">Los envases fuera de bodega no se cuentan como disponibles. Los rotos siguen en el total
        físico hasta su baja.</p>
      <div class="toolbar-actions">
        <button @click="actualizar" class="btn btn-secondary btn-sm">
          <RefreshCw :size="14" /> Actualizar
        </button>
      </div>
    </div>

    <!-- Auditoría de cuadratura: se recalcula con cada acción del panel o del chofer -->
    <section :class="['card', 'audit-card', auditoria.ok ? 'audit-ok' : 'audit-fail']">
      <div class="card-head">
        <div>
          <h2 class="card-title">
            <component :is="auditoria.ok ? ShieldCheck : ShieldAlert" :size="18" />
            {{ auditoria.ok ? 'Cuadratura correcta' : 'Descuadre detectado' }}
          </h2>
          <p class="card-sub">Se verifica con el libro de movimientos del servidor, incluidas las acciones que registra
            el chofer desde su app. Última lectura: {{ horaActualizacion }}</p>
        </div>
      </div>
      <ul class="audit-list">
        <li v-for="c in auditoria.controles" :key="c.nombre" :class="{ fail: !c.ok }">
          <component :is="c.ok ? CircleCheck : CircleX" :size="16" />
          <strong>{{ c.nombre }}</strong>
          <span>{{ c.detalle }}</span>
        </li>
      </ul>
    </section>

    <!-- Disponibles vs total físico (PBI 72, criterio 4) -->
    <div class="split-grid">
      <section class="card stock-block">
        <span class="block-label">Disponibles para despacho</span>
        <div class="block-value">{{ inv.llenosCentral }}<span class="unit">llenos en bodega central</span></div>
      </section>
      <section class="card stock-block">
        <span class="block-label">Total físico en bodega</span>
        <div class="block-value">{{ totalFisicoBodega }}<span class="unit">llenos + vacíos + rotos</span></div>
      </section>
      <!-- Se mueve con cada entrega: baja un lleno y sube un vacío -->
      <section class="card stock-block">
        <span class="block-label">En furgones (en vivo)</span>
        <div class="block-value">{{ carga.total }}<span class="unit">envases a bordo · {{ entregadosHoy }} bidones entregados
            hoy</span></div>
        <CargaFurgonBar :llenos="carga.llenos" :vacios="carga.vacios" :no-devueltos="carga.noDevueltos" :rotos="carga.rotos" />
        <div v-for="f in furgonesEnRuta" :key="f.id" class="mini-furgon">
          <span>{{ f.nombre }}</span>
          <span class="font-mono">{{ f.carga.llenos }} llenos · {{ f.carga.vacios }} vacíos</span>
        </div>
      </section>
      <section class="card stock-block">
        <span class="block-label">En clientes</span>
        <div class="block-value">{{ inv.pendientesDevolucion }}<span class="unit">envases pendientes de devolución</span></div>
      </section>
    </div>

    <!-- Stock por formato: 20 L y 10 L se cuentan por separado; precio y cupos los define el administrador -->
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Stock por formato</h2>
          <p class="card-sub">Cada formato tiene su propio stock: un vacío de 10 L solo se rellena como 10 L. Los cupos
            indican cuánto espacio ocupa un bidón en el furgón (20 L = 1 cupo).</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="mini-table formatos-table">
          <thead>
            <tr>
              <th>Formato</th><th>Llenos</th><th>Vacíos</th><th>En furgones</th><th>Rotos</th>
              <th>Precio</th><th>Cupos</th><th v-if="esAdministrador"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="f in formatos" :key="f.producto.id" :class="{ inactivo: !f.producto.activo }">
              <td class="font-bold">{{ f.producto.nombre }}
                <span v-if="!f.producto.activo" class="badge badge-neutral">No se vende</span></td>
              <td class="font-mono">{{ f.stock.llenosBodega }}</td>
              <td class="font-mono">{{ f.stock.vaciosBodega }}</td>
              <td class="font-mono">{{ f.stock.transitoLlenos + f.stock.transitoVacios }}</td>
              <td class="font-mono">{{ f.stock.rotosBodega }}</td>
              <td>
                <input v-if="esAdministrador && edicion[f.producto.id]" v-model.number="edicion[f.producto.id].precio"
                  type="number" min="1" step="50" class="input-celda" :aria-label="`Precio ${f.producto.nombre}`" />
                <span v-else class="font-mono">{{ formatCLP(f.producto.precio) }}</span>
              </td>
              <td>
                <input v-if="esAdministrador && edicion[f.producto.id]" v-model.number="edicion[f.producto.id].cupos"
                  type="number" min="0.1" max="10" step="0.1" class="input-celda input-corto"
                  :aria-label="`Cupos en el furgón ${f.producto.nombre}`" />
                <span v-else class="font-mono">{{ formatCupos(f.producto.cupos) }}</span>
              </td>
              <td v-if="esAdministrador" class="cell-right">
                <div class="acciones-formato">
                  <button v-if="cambioPendiente(f.producto)" @click="guardarFormato(f.producto)" class="btn btn-primary btn-sm">
                    Guardar
                  </button>
                  <button v-if="f.stock.vaciosBodega > 0" @click="rellenar(f.producto.id, f.stock.vaciosBodega)"
                    class="btn btn-secondary btn-sm">
                    Rellenar {{ Math.min(10, f.stock.vaciosBodega) }}
                  </button>
                  <button v-if="f.stock.rotosBodega > 0" @click="bajaRotoDe = f.producto" class="btn btn-danger-outline btn-sm">
                    Baja de roto
                  </button>
                  <button @click="cambiarVenta(f.producto)" class="btn btn-secondary btn-sm">
                    {{ f.producto.activo ? 'Pausar venta' : 'Reanudar venta' }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Ecuación continua -->
    <section class="card sync-card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Cuadratura continua de stock</h2>
          <p class="card-sub">Sincronizada con despacho, chofer y fichas de clientes.</p>
        </div>
        <span class="badge badge-primary">En tiempo real</span>
      </div>
      <div class="equation-strip">
        <div class="eq-item"><span class="eq-num">{{ inv.llenosCentral }}</span><span class="eq-lbl">Llenos</span></div>
        <span class="eq-op">+</span>
        <div class="eq-item"><span class="eq-num text-success">{{ inv.vaciosCentral }}</span><span class="eq-lbl">Vacíos</span></div>
        <span class="eq-op">+</span>
        <div class="eq-item"><span class="eq-num">{{ inv.enTransito }}</span><span class="eq-lbl">En furgones</span>
          <span class="eq-det">{{ carga.llenos }} ll · {{ carga.vacios }} va</span></div>
        <span class="eq-op">+</span>
        <div class="eq-item"><span class="eq-num text-warning">{{ inv.pendientesDevolucion }}</span><span class="eq-lbl">Pendientes</span></div>
        <span class="eq-op">+</span>
        <div class="eq-item"><span class="eq-num text-danger">{{ inv.rotosBodega }}</span><span class="eq-lbl">Rotos</span></div>
        <span class="eq-op">=</span>
        <div class="eq-total"><span class="eq-num font-mono">{{ appStore.totalStockContinuo.value }}</span><span class="eq-lbl">Stock total</span></div>
      </div>
      <div class="sync-ops">
        <span class="text-sm text-muted">Bajas definitivas acumuladas: <strong>{{ inv.bajasDefinitivas60d }}</strong>
          (fuera del total)</span>
        <!-- Embotellación y baja física por formato: en "Stock por formato" (solo administrador) -->
      </div>
    </section>

    <!-- Bodega de rotos con historial por rotura (PBI 68) -->
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Registro de la bodega de rotos</h2>
          <p class="card-sub">Cada rotura informada en ruta queda registrada hasta que el administrador autorice su baja
            definitiva. El historial se conserva después de la baja.</p>
        </div>
        <span class="badge badge-danger">{{ inv.rotosBodega }} pendientes de baja</span>
      </div>
      <div v-if="roturas.length === 0" class="empty-box">No hay roturas registradas en bodega.</div>
      <div v-else class="table-wrap">
        <table class="mini-table">
          <thead>
            <tr><th>Fecha</th><th>Pedido</th><th>Cantidad</th><th>Detalle</th><th>Estado</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in roturas" :key="r.id">
              <td class="font-mono">{{ r.fecha ? formatFechaCorta(r.fecha) : '—' }}</td>
              <td>{{ r.codigoPedido }}<span v-if="r.pedidoId" class="text-xs text-muted"> · {{ r.clienteNombre }} · {{ r.producto }}</span></td>
              <td class="font-mono">{{ r.cantidad }}</td>
              <td class="text-sm">{{ r.detalle }}</td>
              <td>
                <button v-if="r.estado === 'por_clasificar'" @click="clasificar(r.reporteId)" class="btn btn-secondary btn-sm">
                  Clasificar a rotos
                </button>
                <span v-else :class="['badge', r.estado === 'pendiente_baja' ? 'badge-danger' : 'badge-neutral']">
                  {{ r.estado === 'pendiente_baja' ? 'Pendiente de baja' : 'Baja autorizada' }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Envases pendientes de devolución (PBI 72, criterios 1-3) -->
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Envases pendientes de devolución</h2>
          <p class="card-sub">A los 30 días pasan a no retornados; a los 60, solo el administrador puede darlos de baja.
            "Programar retiro" crea una parada solo de retiro para planificarla en el calendario.</p>
        </div>
        <div class="legend">
          <span class="badge badge-warning">Pendiente</span>
          <span class="badge badge-danger">No retornó (30+)</span>
        </div>
      </div>
      <div v-if="appStore.registrosPendientes.value.length === 0" class="empty-box">No hay envases pendientes. 👌</div>
      <div v-else class="table-wrap">
        <table class="mini-table">
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Pedido</th>
              <th>Fecha original</th>
              <th>Antigüedad</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in appStore.registrosPendientes.value" :key="r.id">
              <td class="font-bold">{{ r.clienteNombre }} <span class="text-xs text-muted">({{ r.cantidad }})</span></td>
              <td class="font-mono">{{ r.pedidoCodigo }}</td>
              <td class="font-mono">{{ formatFechaCorta(r.fechaOrigen) }}</td>
              <td class="font-mono">{{ r.dias }} días</td>
              <td>
                <span v-if="r.dias >= 60" class="badge badge-danger">Baja disponible</span>
                <span v-else-if="r.dias >= 30" class="badge badge-danger">No retornó</span>
                <span v-else class="badge badge-warning">Pendiente</span>
              </td>
              <td class="cell-right acciones-envase">
                <span v-if="retiroDe(r.clienteId)" class="badge badge-plan" :title="`Estado: ${estadoRetiro(r.clienteId)}`">
                  {{ retiroDe(r.clienteId)!.codigo }} · {{ estadoRetiro(r.clienteId) }}
                </span>
                <button v-else @click="programarRetiro(r.clienteId)" class="btn btn-secondary btn-sm">Programar retiro</button>
                <button v-if="r.dias >= 60 && esAdministrador" @click="registroBaja = r" class="btn btn-danger-outline btn-sm">Dar de baja</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <details v-if="historial.length" class="historial">
        <summary>Historial de resoluciones ({{ historial.length }})</summary>
        <div class="list-rows">
          <div v-for="r in historial" :key="r.id" class="list-row">
            <div class="row-main">
              <span class="font-bold">{{ r.clienteNombre }} · {{ r.pedidoCodigo }}</span>
              <span class="text-xs text-muted">Origen {{ formatFechaCorta(r.fechaOrigen) }} · resuelto {{ r.fechaResolucion }}</span>
            </div>
            <span :class="['badge', r.estado === 'retirado' ? 'badge-success' : 'badge-danger']">
              {{ r.estado === 'retirado' ? 'Retirado' : 'Baja por no retorno' }}
            </span>
          </div>
        </div>
      </details>
    </section>

    <!-- Cuenta única de depósito para transferencias -->
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Cuenta para transferencias</h2>
          <p class="card-sub">Las transferencias se abonan a la cuenta activa registrada en el servidor. Los datos
            reales de la cuenta dependen del PBI 63.</p>
        </div>
      </div>
      <div class="list-row is-active-account">
        <div class="row-main">
          <strong>{{ appStore.cuentaActiva.value.banco }}</strong>
          <span class="text-sm font-mono text-muted">N° {{ appStore.cuentaActiva.value.numeroCuenta }}</span>
        </div>
        <span class="text-sm text-muted">{{ appStore.cuentaActiva.value.comprobantesProcesados }} comprobante(s) validados</span>
      </div>
    </section>

    <!-- Confirmaciones (reemplazan confirm() del navegador) -->
    <div v-if="bajaRotoDe" class="modal-overlay" @click.self="bajaRotoDe = null">
      <div class="modal-content modal-sm" role="alertdialog" aria-modal="true">
        <div class="modal-header"><h3>Autorizar baja física</h3></div>
        <div class="modal-body">Confirma la inspección física y la baja definitiva de 1 bidón de {{ bajaRotoDe.litros }} L
          inservible de la bodega de rotos.</div>
        <div class="modal-footer">
          <button @click="bajaRotoDe = null" class="btn btn-secondary">Cancelar</button>
          <button @click="bajaRoto" class="btn btn-accent-red">Autorizar baja</button>
        </div>
      </div>
    </div>

    <div v-if="registroBaja" class="modal-overlay" @click.self="registroBaja = null">
      <div class="modal-content modal-sm" role="alertdialog" aria-modal="true">
        <div class="modal-header"><h3>Baja por no retorno</h3></div>
        <div class="modal-body">
          {{ registroBaja.cantidad }} envase(s) de <strong>{{ registroBaja.clienteNombre }}</strong> sin devolución desde el
          {{ formatFechaCorta(registroBaja.fechaOrigen) }}. Quedará un mensaje persistente en la ficha del cliente para el
          administrativo.
        </div>
        <div class="modal-footer">
          <button @click="registroBaja = null" class="btn btn-secondary">Cancelar</button>
          <button @click="bajaNoRetornado" class="btn btn-accent-red">Dar de baja</button>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { CircleCheck, CircleX, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-vue-next';
import CargaFurgonBar from '../../components/CargaFurgonBar.vue';
import { appStore } from '../../store/useAppStore';
import { notificar } from '../../store/useToast';
import { session } from '../../store/useSession';
import { formatCLP, formatCupos, formatFechaCorta } from '../../utils/formato';
import type { Producto, RegistroEnvase, StockFormato } from '../../types';

const inv = computed(() => appStore.state.inventario);
const carga = computed(() => appStore.cargaFurgones.value);
const furgonesEnRuta = computed(() => appStore.state.turnos
  .filter(t => t.estado === 'en_ruta')
  .map(t => ({
    id: t.id,
    nombre: appStore.vehiculo(t.vehiculoId)?.modelo.replace(/\s*\(.*\)$/, '') ?? t.vehiculoId,
    carga: appStore.cargaDeTurno(t)
  })));
// Bidones efectivamente entregados hoy (cambia con cada confirmación del chofer)
const entregadosHoy = computed(() => appStore.paradasDeHoy.value
  .filter(p => p.estado === 'entregado' || p.estado === 'parcial')
  .reduce((acc, p) => acc + (p.cantidadEntregada ?? p.cantidadBidones), 0));
const auditoria = computed(() => appStore.auditoria.value);
const horaActualizacion = computed(() => {
  const t = appStore.state.actualizadoEn;
  return t ? new Date(t).toLocaleTimeString('es-CL') : '—';
});

const esAdministrador = computed(() => session.user?.rol === 'administrador');

// Ejecuta una acción del servidor y muestra el resultado o el motivo del rechazo
async function ejecutar(accion: () => Promise<unknown>, exito: string) {
  try {
    await accion();
    notificar(exito, 'exito');
  } catch (err) {
    notificar((err as Error).message, 'error', 6000);
  }
}

function actualizar() {
  void ejecutar(() => appStore.recargar(), 'Inventario actualizado.');
}

function rellenar(productoId: string, vacios: number) {
  const n = Math.min(10, vacios);
  const litros = appStore.producto(productoId)?.litros ?? 20;
  void ejecutar(() => appStore.sanitizarYRecargar(n, productoId), `${n} vacíos de ${litros} L sanitizados pasan a llenos.`);
}

// Formatos con su stock y los valores que edita el administrador (precio y cupos)
const STOCK_VACIO: Omit<StockFormato, 'productoId'> = {
  llenosBodega: 0, vaciosBodega: 0, rotosBodega: 0, rotosEnBodegaDeRotos: 0, transitoLlenos: 0, transitoVacios: 0
};
const formatos = computed(() => appStore.state.productos.map(producto => ({
  producto,
  stock: appStore.stockDe(producto.id) ?? { productoId: producto.id, ...STOCK_VACIO }
})));
const edicion = reactive<Record<string, { precio: number; cupos: number }>>({});
// Se sincroniza con cada lectura del servidor sin pisar lo que el administrador está escribiendo
watch(() => appStore.state.productos, productos => {
  productos.forEach(p => {
    if (!edicion[p.id] || !cambioPendiente(p)) edicion[p.id] = { precio: p.precio, cupos: p.cupos };
  });
}, { immediate: true });
function cambioPendiente(p: Producto) {
  const e = edicion[p.id];
  return !!e && (e.precio !== p.precio || e.cupos !== p.cupos);
}
async function guardarFormato(p: Producto) {
  const e = { ...edicion[p.id] };
  await ejecutar(() => appStore.actualizarFormato(p.id, e),
    `${p.nombre}: ${formatCLP(e.precio)} y ${formatCupos(e.cupos)} cupo(s) en el furgón.`);
}
function cambiarVenta(p: Producto) {
  void ejecutar(() => appStore.actualizarFormato(p.id, { activo: !p.activo }),
    p.activo ? `${p.nombre} ya no se ofrece en pedidos nuevos.` : `${p.nombre} vuelve a la venta.`);
}

function clasificar(reporteId?: string) {
  if (reporteId) void ejecutar(() => appStore.clasificarRotura(reporteId), 'Rotura clasificada a la bodega de rotos.');
}

// Retiros de envases pendientes (parada solo de retiro, sin pedido nuevo)
const retiroDe = (clienteId: string) => appStore.retiroAbierto(clienteId);
const ETIQUETA_RETIRO: Record<string, string> = {
  pagado: 'por planificar', programado: 'programado', en_despacho: 'en ruta', ausente: 'cliente ausente'
};
function estadoRetiro(clienteId: string) {
  const r = retiroDe(clienteId);
  return r ? ETIQUETA_RETIRO[r.estado] ?? r.estado : '';
}
async function programarRetiro(clienteId: string) {
  try {
    const codigo = await appStore.programarRetiro(clienteId);
    notificar(`${codigo} creado: queda por planificar en el calendario.`, 'exito', 4500);
  } catch (err) {
    notificar((err as Error).message, 'error');
  }
}
const totalFisicoBodega = computed(() => inv.value.llenosCentral + inv.value.vaciosCentral + inv.value.rotosBodega);
// El servidor entrega el historial del más reciente al más antiguo
const historial = computed(() => appStore.state.registrosEnvases.filter(r => r.estado !== 'pendiente'));

// Registros de rotura: primero los por clasificar, luego los pendientes de baja y al final el historial
const PRIORIDAD_ROTURA = { por_clasificar: 0, pendiente_baja: 1, baja_definitiva: 2 } as const;
const roturas = computed(() => [...appStore.state.roturasBodega]
  .sort((a, b) => PRIORIDAD_ROTURA[a.estado] - PRIORIDAD_ROTURA[b.estado]));

const bajaRotoDe = ref<Producto | null>(null);
const registroBaja = ref<RegistroEnvase | null>(null);

async function bajaRoto() {
  const p = bajaRotoDe.value;
  if (!p) return;
  bajaRotoDe.value = null;
  await ejecutar(() => appStore.autorizarBajaRotoAdmin(p.id, 1), `Baja física autorizada (${p.nombre}).`);
}

async function bajaNoRetornado() {
  const r = registroBaja.value;
  if (!r) return;
  registroBaja.value = null;
  await ejecutar(() => appStore.darDeBajaNoRetornado(r.id), `Baja registrada para ${r.clienteNombre}.`);
}
</script>

<style scoped>
.toolbar-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.formatos-table tr.inactivo td {
  color: var(--zun-gris-medium);
}

.input-celda {
  width: 96px;
  padding: 4px 8px;
  font-family: var(--font-mono);
  font-size: 0.85rem;
  border: 1px solid var(--zun-border);
  border-radius: 6px;
  background: var(--zun-blanco);
}

.input-celda.input-corto {
  width: 64px;
}

.acciones-formato {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
  flex-wrap: wrap;
}

.split-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
}

.stock-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.block-label {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--zun-gris);
}

.block-value {
  font-family: var(--font-mono);
  font-size: 2rem;
  font-weight: 800;
  color: var(--zun-negro);
  line-height: 1.1;
  display: flex;
  flex-direction: column;
}

.block-value .unit {
  font-family: var(--font-body);
  font-size: 0.8rem;
  font-weight: 500;
  color: var(--zun-gris);
  margin-top: 4px;
}

.sync-card {
  border-left: 4px solid var(--zun-rojo);
}

.equation-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 18px 22px;
  background: var(--zun-blanco-sutil);
  border: 1px solid var(--zun-border);
  border-radius: var(--radius-sm);
}

.eq-item,
.eq-total {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.eq-num {
  font-family: var(--font-mono);
  font-size: 1.4rem;
  font-weight: 800;
}

.eq-det {
  font-family: var(--font-mono);
  font-size: 0.66rem;
  color: var(--am-petroleo);
}

.mini-furgon {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.74rem;
  color: var(--zun-gris-dark);
}

.eq-lbl {
  font-size: 0.72rem;
  color: var(--zun-gris);
}

.eq-op {
  font-size: 1.3rem;
  font-weight: 800;
  color: var(--zun-gris);
}

.eq-total {
  background: var(--zun-blanco);
  border: 2px solid var(--zun-negro);
  padding: 6px 18px;
  border-radius: 8px;
}

.sync-ops {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 16px;
}

.legend {
  display: flex;
  gap: 6px;
}

.table-wrap {
  overflow-x: auto;
}

.mini-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.88rem;
}

.mini-table th {
  text-align: left;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--zun-gris);
  padding: 10px 12px;
  border-bottom: 1px solid var(--zun-border);
  white-space: nowrap;
}

.mini-table td {
  padding: 12px;
  border-bottom: 1px solid var(--zun-border);
  white-space: nowrap;
}

.acciones-envase {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
  align-items: center;
}

.cell-right {
  text-align: right;
}

.historial {
  margin-top: 18px;
}

.historial summary {
  cursor: pointer;
  font-size: 0.86rem;
  font-weight: 700;
  margin-bottom: 12px;
}

.is-active-account {
  background: var(--zun-blanco);
  border: 2px solid var(--zun-negro);
}

.acc-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.acc-counter {
  min-width: 220px;
}

.counter-label {
  display: flex;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  margin-bottom: 6px;
}

.counter-bar {
  height: 8px;
  background: var(--zun-border);
  border-radius: 9999px;
  overflow: hidden;
}

.counter-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--am-petroleo), var(--am-turquesa));
}

.audit-card .card-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.audit-ok {
  border-left: 4px solid var(--zun-verde);
}

.audit-ok .card-title {
  color: #065f46;
}

.audit-fail {
  border-left: 4px solid var(--zun-rojo);
  background: var(--zun-rojo-light);
}

.audit-fail .card-title {
  color: #991b1b;
}

.audit-list {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 8px 20px;
}

.audit-list li {
  display: grid;
  grid-template-columns: 16px 1fr;
  column-gap: 8px;
  align-items: center;
  font-size: 0.84rem;
  color: #065f46;
}

.audit-list li span {
  grid-column: 2;
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: var(--zun-gris);
}

.audit-list li.fail {
  color: #991b1b;
}

.modal-sm {
  max-width: 440px;
}

.modal-sm .modal-body {
  font-size: 0.92rem;
  line-height: 1.55;
}
</style>
