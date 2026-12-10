<template>
  <div class="view-stack">
    <div class="view-toolbar">
      <div class="filter-tags" role="tablist" aria-label="Filtrar por estado">
        <button v-for="st in estadosFiltro" :key="st" role="tab" :aria-selected="filtroEstado === st"
          :class="['tag-btn', { active: filtroEstado === st }]" @click="filtroEstado = st">
          {{ formatEstadoLabel(st) }}
          <span class="tag-count">{{ conteoEstado(st) }}</span>
        </button>
      </div>
      <button @click="mostrarModalPedido = true" class="btn btn-primary">
        <Plus :size="16" /> Crear pedido
      </button>
    </div>

    <div class="search-input-wrapper">
      <Search :size="16" class="search-icon" />
      <input v-model="filtroBusqueda" type="search" aria-label="Buscar pedidos"
        placeholder="Buscar por cliente, teléfono, dirección o código..." />
    </div>

    <div class="table-card card">
      <table class="data-table">
        <thead>
          <tr>
            <th>Código</th>
            <th>Cliente y contacto</th>
            <th>Dirección</th>
            <th>Bidones</th>
            <th>Pago</th>
            <th>Total</th>
            <th>Estado</th>
            <th>Acción</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in pedidosFiltrados" :key="p.id" :class="{ 'row-warning': p.tieneAlertaDeuda }">
            <td class="font-mono font-bold nowrap" data-label="Código">{{ p.codigo }}</td>
            <td data-label="Cliente">
              <div class="cell-stack">
                <span class="font-bold">{{ p.clienteNombre }}</span>
                <span class="text-sm text-muted">{{ p.telefono }}</span>
                <span v-if="p.tieneAlertaDeuda" class="badge badge-alert">Debe {{ p.deudaEnvasesPendiente }}
                  envase(s)</span>
              </div>
            </td>
            <td data-label="Dirección">
              <div class="cell-stack">
                <span>{{ p.direccion }}</span>
                <span class="comuna-pill">{{ p.comuna }}</span>
              </div>
            </td>
            <td data-label="Bidones">
              <span v-if="p.tipo === 'retiro'" class="badge badge-alert">Retiro {{ p.retiroEnvases }} vacío(s)</span>
              <span v-else class="badge badge-neutral">{{ p.cantidadBidones }} × {{ p.litros }} L</span>
            </td>
            <td data-label="Pago">
              <div class="cell-stack">
                <span class="font-semibold">{{ p.medioPago === 'webpay' ? 'Webpay Plus' : 'Transferencia' }}</span>
                <span class="text-xs text-muted">{{ p.promesaEntrega }}</span>
              </div>
            </td>
            <td class="font-mono font-bold" data-label="Total">
              {{ p.tipo === 'retiro' ? 'Sin cobro' : p.total === 0 && p.pedidoOrigenCodigo ? 'Pagado' : formatCLP(p.total) }}
            </td>
            <td data-label="Estado">
              <span :class="['badge', getBadgeClass(p.estado)]">{{ formatEstado(p.estado) }}</span>
            </td>
            <td data-label="Acción">
              <div class="action-buttons">
                <button v-if="p.requiereAutorizacion && puedeAutorizar && p.estado !== 'cancelado' && p.estado !== 'entregado'"
                  @click="abrirAutorizacion(p)" class="btn btn-secondary btn-sm"
                  title="Cliente con envases no retornados: coordina por WhatsApp y decide">
                  Autorizar
                </button>
                <span v-else-if="p.requiereAutorizacion && p.estado !== 'cancelado' && p.estado !== 'entregado'"
                  class="badge badge-alert" title="Lo autoriza el administrativo">Requiere autorización</span>
                <div v-if="opcionesCobro(p.estado).length && puedeCobrar" class="cobrar">
                  <button type="button" class="btn btn-secondary btn-sm" :id="`cobrar-${p.id}`"
                    :aria-expanded="menuCobro === p.id" aria-haspopup="menu" :aria-controls="`menu-cobro-${p.id}`"
                    :disabled="ocupado" @click.stop="alternarCobro(p.id, $event)" @keydown="teclaAbrirCobro($event, p.id)">
                    Cobrar
                  </button>
                  <div v-if="menuCobro === p.id" :id="`menu-cobro-${p.id}`" class="cobrar-menu" role="menu"
                    :style="estiloMenu" @keydown="teclaMenu($event, p.id)">
                    <button v-for="opcion in opcionesCobro(p.estado)" :key="opcion" type="button" role="menuitem"
                      @click="elegirCobro(opcion, p)">
                      {{ etiquetaCobro[opcion] }}
                    </button>
                  </div>
                </div>
                <button v-if="p.estado === 'pagado' && !p.requiereAutorizacion" @click="asignarDespacho(p)"
                  class="btn btn-primary btn-sm" :disabled="ocupado">
                  Asignar hoy
                </button>
                <button @click="pedidoDetalle = p" class="btn btn-secondary btn-sm" aria-label="Ver detalle">
                  <Eye :size="15" />
                </button>
              </div>
            </td>
          </tr>
          <tr v-if="pedidosFiltrados.length === 0">
            <td colspan="8" class="empty-state">No se encontraron pedidos con los criterios seleccionados.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <NuevoPedidoModal v-if="mostrarModalPedido" @cerrar="mostrarModalPedido = false" />

    <!-- Autorizar pedido de un cliente con envases no retornados (dueño o ventas) -->
    <div v-if="modalAutorizacion" class="modal-overlay" @click.self="modalAutorizacion = null">
      <div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="titulo-autorizar">
        <div class="modal-header">
          <h2 id="titulo-autorizar">Autorizar pedido {{ modalAutorizacion.codigo }}</h2>
          <button @click="modalAutorizacion = null" class="btn-close" aria-label="Cerrar">&times;</button>
        </div>
        <div class="modal-body">
          <p class="mb-4">{{ modalAutorizacion.clienteNombre }} tiene envases no retornados. Coordina por WhatsApp y
            registra la decisión. Ninguna autorización suma stock.</p>
          <p v-if="notaCliente(modalAutorizacion)" class="text-sm text-muted mb-4 nota-cliente">{{ notaCliente(modalAutorizacion) }}</p>
          <div class="form-group">
            <label for="motivo-autorizacion">Motivo o acuerdo</label>
            <input id="motivo-autorizacion" type="text" v-model="motivoAutorizacion" maxlength="300"
              placeholder="Ej: devolverá los envases en esta entrega" />
          </div>
        </div>
        <div class="modal-footer">
          <button @click="autorizar('SIN_RETORNO')" class="btn btn-secondary" :disabled="ocupado || !motivoAutorizacion.trim()">
            Autorizar sin retorno
          </button>
          <button @click="autorizar('CON_RETORNO')" class="btn btn-primary" :disabled="ocupado || !motivoAutorizacion.trim()">
            Autorizar con retorno
          </button>
        </div>
      </div>
    </div>

    <!-- Registrar una transferencia ya recibida (no confirma un link Webpay) -->
    <div v-if="modalTransferenciaPedido" class="modal-overlay" @click.self="modalTransferenciaPedido = null">
      <form class="modal-content" role="dialog" aria-modal="true" aria-labelledby="titulo-transferencia" @submit.prevent="confirmarTransferencia">
        <div class="modal-header">
          <h2 id="titulo-transferencia">Registrar transferencia</h2>
          <button type="button" @click="modalTransferenciaPedido = null" class="btn-close" aria-label="Cerrar">&times;</button>
        </div>
        <div class="modal-body">
          <p class="mb-4">
            Pedido <strong>{{ modalTransferenciaPedido.codigo }}</strong> · Saldo
            <strong>{{ formatCLP(saldoTransferencia) }}</strong>
          </p>
          <div class="current-bank-box mb-4">
            <span class="label">Cuenta de abono</span>
            <strong>{{ appStore.cuentaActiva.value.banco }} ({{ appStore.cuentaActiva.value.numeroCuenta }})</strong>
          </div>
          <div class="form-group">
            <label for="monto-transferencia">Monto</label>
            <input id="monto-transferencia" v-model.number="transferencia.monto" type="number" min="1" :max="saldoTransferencia" required />
          </div>
          <div class="form-group">
            <label for="fecha-transferencia">Fecha</label>
            <input id="fecha-transferencia" v-model="transferencia.fecha" type="date" :max="hoyLocal" required />
          </div>
          <div class="form-group">
            <label for="referencia-transferencia">Número de comprobante (opcional)</label>
            <input id="referencia-transferencia" v-model="transferencia.referencia" type="text" maxlength="80" placeholder="Ej: 001234567" />
          </div>
          <div class="form-group">
            <label for="nota-transferencia">Nota (opcional)</label>
            <input id="nota-transferencia" v-model="transferencia.nota" type="text" maxlength="80" placeholder="Ej: transferencia de la mañana" />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" @click="modalTransferenciaPedido = null" class="btn btn-secondary">Cancelar</button>
          <button type="submit" class="btn btn-success" :disabled="ocupado || !transferenciaValida">
            Registrar transferencia
          </button>
        </div>
      </form>
    </div>

    <!-- Link de Webpay Plus (ambiente de integración de Transbank) -->
    <div v-if="linkPago" class="modal-overlay" @click.self="linkPago = null">
      <div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="titulo-webpay">
        <div class="modal-header">
          <h2 id="titulo-webpay">Link de pago Webpay</h2>
          <button @click="linkPago = null" class="btn-close" aria-label="Cerrar">&times;</button>
        </div>
        <div class="modal-body">
          <p class="mb-4">
            Pedido <strong>{{ linkPago.codigo }}</strong> ·
            <strong>{{ formatCLP(linkPago.monto) }}</strong>
          </p>
          <p class="text-sm text-muted mb-4">
            Ambiente de integración de Transbank: no se cobra dinero real. El link no caduca: el cliente puede pagarlo horas después.
            Cada intento en el formulario de Webpay dura 5 minutos; si se acaba el tiempo, el mismo link abre uno nuevo.
            El pedido pasa a pagado solo cuando Transbank autoriza.
          </p>
          <div class="form-group">
            <label for="link-webpay">Link de pago</label>
            <input id="link-webpay" ref="campoLink" class="link-webpay" type="text" readonly :value="linkPago.enlace" @focus="seleccionarLink" />
          </div>
          <p v-if="avisoCopia" class="text-sm" role="status">{{ avisoCopia }}</p>
          <p v-if="!linkPago.telefono.trim()" class="text-sm text-muted">Sin teléfono en la ficha: WhatsApp te deja elegir el chat.</p>
        </div>
        <div class="modal-footer">
          <button type="button" @click="copiarLink" class="btn btn-secondary" :aria-live="copiado ? 'polite' : 'off'">{{ copiado ? 'Copiado' : 'Copiar link' }}</button>
          <a class="btn btn-primary" :href="urlWhatsappPago" target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a>
          <a class="btn btn-secondary" :href="linkPago.enlace" target="_blank" rel="noopener">Abrir pago</a>
        </div>
      </div>
    </div>

    <!-- Detalle del pedido -->
    <div v-if="pedidoDetalle" class="modal-overlay" @click.self="pedidoDetalle = null">
      <div class="modal-content" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h2>Pedido {{ pedidoDetalle.codigo }}</h2>
          <button @click="pedidoDetalle = null" class="btn-close" aria-label="Cerrar">&times;</button>
        </div>
        <div class="modal-body">
          <div class="detail-row"><strong>Cliente:</strong> {{ pedidoDetalle.clienteNombre }}</div>
          <div class="detail-row"><strong>Teléfono:</strong> {{ pedidoDetalle.telefono }}</div>
          <div class="detail-row"><strong>Dirección:</strong> {{ pedidoDetalle.direccion }}, {{ pedidoDetalle.comuna }}
          </div>
          <div class="detail-row"><strong>Cantidad:</strong> {{ pedidoDetalle.cantidadBidones }} bidón(es) de {{ pedidoDetalle.litros }} L
            · {{ formatCLP(pedidoDetalle.precioUnitario) }} c/u</div>
          <div class="detail-row" v-if="pedidoDetalle.cantidadEntregada !== undefined">
            <strong>Entregados:</strong> {{ pedidoDetalle.cantidadEntregada }}
            <span v-if="pedidoDetalle.envasesNoDevueltos"> · {{ pedidoDetalle.envasesNoDevueltos }} vacío(s) sin
              devolver</span>
          </div>
          <div class="detail-row"><strong>Total:</strong> {{ formatCLP(pedidoDetalle.total) }}
            <span v-if="pedidoDetalle.recargoDelivery" class="text-muted">(incluye delivery {{
              formatCLP(pedidoDetalle.recargoDelivery) }})</span>
          </div>
          <div class="detail-row"><strong>Estado:</strong> {{ formatEstado(pedidoDetalle.estado) }}</div>
          <div class="detail-row"><strong>Creado:</strong> {{ pedidoDetalle.fechaCreacion }}</div>
          <div class="detail-row" v-if="pedidoDetalle.pedidoOrigenCodigo">
            <strong>Saldo de:</strong> {{ pedidoDetalle.pedidoOrigenCodigo }} (pago original)
          </div>
          <div class="detail-row" v-if="pedidoDetalle.autorizacion && pedidoDetalle.autorizacion !== 'LIBRE'">
            <strong>Autorización:</strong> {{ textoAutorizacion(pedidoDetalle.autorizacion) }}
          </div>
          <div class="detail-row" v-if="pedidoDetalle.incidencia">
            <strong>Incidencia:</strong>
            <span class="badge badge-danger">{{ pedidoDetalle.incidencia.tipo }}: {{ pedidoDetalle.incidencia.detalle
              }}</span>
          </div>
        </div>
        <div class="modal-footer">
          <button @click="pedidoDetalle = null" class="btn btn-primary">Cerrar</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Eye, Plus, Search } from 'lucide-vue-next';
import NuevoPedidoModal from '../../components/NuevoPedidoModal.vue';
import { appStore } from '../../store/useAppStore';
import { notificar } from '../../store/useToast';
import { session } from '../../store/useSession';
import { etiquetaCobro, opcionesCobro, type OpcionCobro } from '../../utils/cobro';
import { formatCLP, formatEstado, formatEstadoLabel, getBadgeClass } from '../../utils/formato';
import { copiarTexto } from '../../utils/portapapeles';
import { mensajeLinkWebpay, urlWhatsapp } from '../../utils/whatsapp';
import type { Pedido } from '../../types';

const estadosFiltro = ['todos', 'pendiente_pago', 'pagado', 'programado', 'en_despacho', 'entregado'];

const filtroBusqueda = ref('');
const filtroEstado = ref('todos');

// La barra de flujo puede abrir esta vista ya filtrada (ej: /pedidos?estado=pendiente_pago)
const route = useRoute();
watch(() => route.query.estado, estado => {
  if (typeof estado === 'string' && estadosFiltro.includes(estado)) filtroEstado.value = estado;
}, { immediate: true });
const mostrarModalPedido = ref(false);
const modalTransferenciaPedido = ref<Pedido | null>(null);
const transferencia = ref({ monto: 0, fecha: '', referencia: '', nota: '' });
const saldoTransferencia = computed(() =>
  modalTransferenciaPedido.value ? appStore.saldoPendiente(modalTransferenciaPedido.value.id) : 0);
const transferenciaValida = computed(() =>
  Number.isInteger(transferencia.value.monto) &&
  transferencia.value.monto >= 1 &&
  transferencia.value.monto <= saldoTransferencia.value &&
  /^\d{4}-\d{2}-\d{2}$/.test(transferencia.value.fecha));
const pedidoDetalle = ref<Pedido | null>(null);

function conteoEstado(estado: string) {
  return estado === 'todos'
    ? appStore.state.pedidos.length
    : appStore.state.pedidos.filter(p => p.estado === estado).length;
}

const pedidosFiltrados = computed(() => {
  const q = filtroBusqueda.value.toLowerCase().trim();
  return appStore.state.pedidos.filter(p => {
    const matchFiltro = filtroEstado.value === 'todos' || p.estado === filtroEstado.value;
    const matchQuery = !q ||
      p.codigo.toLowerCase().includes(q) ||
      p.clienteNombre.toLowerCase().includes(q) ||
      p.telefono.includes(q) ||
      p.direccion.toLowerCase().includes(q);
    return matchFiltro && matchQuery;
  });
});

const puedeAutorizar = computed(() =>
  session.user?.rol === 'administrador' || session.user?.rol === 'administrativo');
const puedeCobrar = puedeAutorizar;
const ocupado = ref(false);

// Ejecuta una acción del servidor y muestra su resultado o el motivo del rechazo
async function ejecutar(accion: () => Promise<unknown>, exito: string) {
  if (ocupado.value) return false;
  ocupado.value = true;
  try {
    await accion();
    notificar(exito, 'exito');
    return true;
  } catch (err) {
    notificar((err as Error).message, 'error', 6000);
    return false;
  } finally {
    ocupado.value = false;
  }
}

const linkPago = ref<{ codigo: string; enlace: string; monto: number; nombre: string; telefono: string } | null>(null);
const campoLink = ref<HTMLInputElement | null>(null);
const copiado = ref(false);
const avisoCopia = ref('');
const menuCobro = ref<string | null>(null);
const estiloMenu = ref({ top: '0px', left: '0px' });
const hoyLocal = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

const urlWhatsappPago = computed(() => {
  if (!linkPago.value) return 'https://wa.me/';
  const mensaje = mensajeLinkWebpay({
    nombre: linkPago.value.nombre,
    codigo: linkPago.value.codigo,
    monto: formatCLP(linkPago.value.monto),
    enlace: linkPago.value.enlace,
  });
  return urlWhatsapp(linkPago.value.telefono, mensaje);
});

function cerrarCobro() {
  menuCobro.value = null;
}

function alternarCobro(id: string, event?: Event) {
  if (menuCobro.value === id) {
    cerrarCobro();
    return;
  }
  const boton = (event?.currentTarget as HTMLElement | undefined) ?? document.getElementById(`cobrar-${id}`);
  if (boton) {
    const rect = boton.getBoundingClientRect();
    const ancho = 220;
    const alto = 96;
    const abreArriba = window.innerHeight - rect.bottom < alto + 80;
    const left = Math.max(8, Math.min(rect.right - ancho, window.innerWidth - ancho - 8));
    estiloMenu.value = {
      top: `${abreArriba ? Math.max(8, rect.top - alto - 4) : rect.bottom + 4}px`,
      left: `${left}px`,
    };
  }
  menuCobro.value = id;
  ignorarScroll = true;
  void nextTick(() => {
    document.querySelector<HTMLButtonElement>(`#menu-cobro-${id} [role="menuitem"]`)?.focus();
    setTimeout(() => {
      ignorarScroll = false;
    }, 0);
  });
}

function teclaAbrirCobro(event: KeyboardEvent, id: string) {
  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
    if (menuCobro.value === id && event.key !== 'ArrowDown') return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (menuCobro.value !== id) alternarCobro(id);
      else document.querySelector<HTMLButtonElement>(`#menu-cobro-${id} [role="menuitem"]`)?.focus();
    }
  }
}

function teclaMenu(event: KeyboardEvent, id: string) {
  const items = [...document.querySelectorAll<HTMLButtonElement>(`#menu-cobro-${id} [role="menuitem"]`)];
  const indice = items.indexOf(document.activeElement as HTMLButtonElement);
  if (event.key === 'Escape') {
    event.preventDefault();
    cerrarCobro();
    document.getElementById(`cobrar-${id}`)?.focus();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const paso = event.key === 'ArrowDown' ? 1 : -1;
    items[(indice + paso + items.length) % items.length]?.focus();
  } else if (event.key === 'Tab') {
    cerrarCobro();
  }
}

function clicFueraCobro(event: MouseEvent) {
  const destino = event.target;
  if (destino instanceof Element && destino.closest('.cobrar')) return;
  cerrarCobro();
}

let ignorarScroll = false;
function alDesplazar() {
  if (!ignorarScroll) cerrarCobro();
}
onMounted(() => {
  document.addEventListener('click', clicFueraCobro);
  window.addEventListener('scroll', alDesplazar, true);
  window.addEventListener('resize', cerrarCobro);
});
onUnmounted(() => {
  document.removeEventListener('click', clicFueraCobro);
  window.removeEventListener('scroll', alDesplazar, true);
  window.removeEventListener('resize', cerrarCobro);
});

function elegirCobro(opcion: OpcionCobro, p: Pedido) {
  cerrarCobro();
  if (opcion === 'webpay') void abrirLinkWebpay(p);
  else abrirModalTransferencia(p);
}

async function abrirLinkWebpay(p: Pedido) {
  if (ocupado.value) return;
  ocupado.value = true;
  copiado.value = false;
  avisoCopia.value = '';
  try {
    const link = await appStore.crearLinkWebpay(p.id);
    linkPago.value = {
      codigo: p.codigo,
      enlace: link.enlace,
      monto: link.monto,
      nombre: p.clienteNombre,
      telefono: p.telefono,
    };
  } catch (err) {
    notificar((err as Error).message, 'error', 6000);
  } finally {
    ocupado.value = false;
  }
}

function seleccionarLink(event: FocusEvent) {
  (event.target as HTMLInputElement).select();
}

async function copiarLink() {
  if (!linkPago.value) return;
  const resultado = await copiarTexto(linkPago.value.enlace, campoLink.value);
  if (resultado === 'copiado') {
    copiado.value = true;
    avisoCopia.value = '';
    return;
  }
  copiado.value = false;
  avisoCopia.value = 'El link quedó seleccionado. Cópialo con Ctrl+C.';
}

function abrirModalTransferencia(p: Pedido) {
  modalTransferenciaPedido.value = p;
  transferencia.value = {
    monto: appStore.saldoPendiente(p.id),
    fecha: hoyLocal,
    referencia: '',
    nota: '',
  };
}

async function confirmarTransferencia() {
  const p = modalTransferenciaPedido.value;
  if (!p || !transferenciaValida.value) return;
  const ok = await ejecutar(() => appStore.registrarTransferencia(p.id, {
    monto: transferencia.value.monto,
    fecha: transferencia.value.fecha,
    referencia: transferencia.value.referencia,
    nota: transferencia.value.nota,
  }), `Transferencia de ${p.codigo} registrada. El pedido queda pagado si cubre el saldo.`);
  if (ok) modalTransferenciaPedido.value = null;
}

async function asignarDespacho(p: Pedido) {
  if (ocupado.value) return;
  ocupado.value = true;
  try {
    const v = await appStore.asignarPedidoADespacho(p.id);
    notificar(`${p.codigo} planificado para hoy en ${v.modelo.replace(/\s*\(.*\)$/, '')}.`, 'exito');
  } catch (err) {
    notificar((err as Error).message, 'error', 6000);
  } finally {
    ocupado.value = false;
  }
}

// Cliente con envases no retornados: el administrativo autoriza con o sin retorno
const modalAutorizacion = ref<Pedido | null>(null);
const motivoAutorizacion = ref('');
function abrirAutorizacion(p: Pedido) {
  modalAutorizacion.value = p;
  motivoAutorizacion.value = '';
}
const notaCliente = (p: Pedido) => appStore.state.clientes.find(c => c.id === p.clienteId)?.notaNoRetornados ?? '';
async function autorizar(decision: 'CON_RETORNO' | 'SIN_RETORNO') {
  const p = modalAutorizacion.value;
  if (!p) return;
  const ok = await ejecutar(() => appStore.autorizarPedido(p.id, decision, motivoAutorizacion.value.trim()),
    `${p.codigo} autorizado ${decision === 'SIN_RETORNO' ? 'sin retorno' : 'con retorno'}.`);
  if (ok) modalAutorizacion.value = null;
}
const TEXTO_AUTORIZACION: Record<string, string> = {
  PENDIENTE: 'pendiente del administrativo',
  CON_RETORNO: 'autorizado con retorno',
  SIN_RETORNO: 'autorizado sin retorno'
};
const textoAutorizacion = (a: string) => TEXTO_AUTORIZACION[a] ?? a;
</script>

<style scoped>
.nota-cliente {
  white-space: pre-line;
}

.link-webpay {
  width: 100%;
  font-family: var(--font-mono);
  font-size: 0.8rem;
}

.modal-footer {
  flex-wrap: wrap;
}

.filter-tags {
  display: flex;
  gap: 6px;
  background: var(--zun-blanco);
  padding: 5px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--zun-border);
  overflow-x: auto;
  max-width: 100%;
}

.tag-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  font-family: var(--font-mono);
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--zun-gris);
  border-radius: var(--radius-pill);
  border: 1px solid transparent;
  white-space: nowrap;
}

.tag-btn:hover {
  color: var(--acento);
  border-color: var(--acento);
}

.tag-btn.active {
  background: var(--zun-negro);
  color: #ffffff;
  border-color: var(--zun-negro);
}

.tag-count {
  font-size: 0.68rem;
  opacity: 0.7;
}

.search-input-wrapper {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 14px;
  color: var(--zun-gris);
}

.search-input-wrapper input {
  width: 100%;
  padding-left: 40px;
}

.table-card {
  padding: 0;
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
}

.data-table th {
  background: var(--zun-blanco-sutil);
  padding: 14px 18px;
  text-align: left;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--zun-gris);
  border-bottom: 1px solid var(--zun-border);
  white-space: nowrap;
}

.data-table td {
  padding: 16px 18px;
  border-bottom: 1px solid var(--zun-border);
  font-size: 0.88rem;
  vertical-align: middle;
}

.data-table tbody tr:hover td {
  background-color: var(--zun-blanco-sutil);
}

.data-table tr.row-warning td {
  background-color: var(--zun-ambar-light);
}

.nowrap {
  white-space: nowrap;
}

.action-buttons {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cobrar-menu {
  position: fixed;
  z-index: 260;
  width: 220px;
  display: grid;
  padding: 4px;
  background: var(--zun-blanco);
  border: 1px solid var(--zun-border);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
}

.cobrar-menu button {
  text-align: left;
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 0.88rem;
}

.cobrar-menu button:hover,
.cobrar-menu button:focus {
  background: var(--zun-blanco-sutil);
  outline: 2px solid var(--zun-negro);
}

.empty-state {
  text-align: center;
  padding: 48px !important;
  color: var(--zun-gris);
}

.current-bank-box {
  background: var(--zun-blanco-sutil);
  border: 1px solid var(--zun-border);
  border-radius: var(--radius-sm);
  padding: 16px;
}

.current-bank-box .label {
  display: block;
  font-size: 0.78rem;
  color: var(--zun-gris);
}

.detail-row {
  padding: 11px 0;
  border-bottom: 1px solid var(--zun-border);
  font-size: 0.9rem;
}

/* En móvil la tabla se convierte en tarjetas apiladas */
@media (max-width: 760px) {
  .data-table thead {
    display: none;
  }

  .data-table,
  .data-table tbody,
  .data-table tr,
  .data-table td {
    display: block;
    width: 100%;
  }

  .data-table tr {
    padding: 12px 14px;
    border-bottom: 1px solid var(--zun-border);
  }

  .data-table td {
    border: none;
    padding: 5px 0;
    display: flex;
    gap: 12px;
    justify-content: space-between;
    align-items: flex-start;
    text-align: right;
  }

  .data-table td::before {
    content: attr(data-label);
    font-family: var(--font-mono);
    font-size: 0.68rem;
    text-transform: uppercase;
    color: var(--zun-gris);
    text-align: left;
    padding-top: 2px;
  }

  .data-table td .cell-stack {
    align-items: flex-end;
  }

  .data-table td.empty-state::before {
    content: none;
  }
}
</style>
