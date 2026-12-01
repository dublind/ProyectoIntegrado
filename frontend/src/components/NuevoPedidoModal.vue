<template>
  <div class="modal-overlay" @click.self="emit('cerrar')">
    <div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="titulo-nuevo-pedido">
      <div class="modal-header">
        <h2 id="titulo-nuevo-pedido">Registrar pedido (WhatsApp)</h2>
        <button @click="emit('cerrar')" class="btn-close" aria-label="Cerrar">&times;</button>
      </div>

      <!-- novalidate: se desactivan las burbujas nativas del navegador; los errores se muestran junto al campo -->
      <form @submit.prevent="guardar" class="modal-form" novalidate>
        <div class="form-group">
          <label for="np-cliente">Cliente frecuente (prellenado automático)</label>
          <select id="np-cliente" v-model="clienteSeleccionadoId" @change="onClienteSeleccionado">
            <option value="">Nuevo cliente / escribir manualmente</option>
            <option v-for="c in appStore.state.clientes" :key="c.id" :value="c.id">
              {{ c.nombre }} ({{ c.telefono }}){{ c.deudaEnvases > 0 ? ` · debe ${c.deudaEnvases} envase(s)` : '' }}
            </option>
          </select>
        </div>

        <!-- Alerta de envases pendientes -->
        <div v-if="deudaCliente > 0" class="debt-warning-banner">
          <AlertTriangle :size="18" class="warn-icon" />
          <div>
            <strong>Botellones pendientes de devolución</strong>
            <p>Este cliente adeuda <strong>{{ deudaCliente }} botellón(es)</strong> de entregas previas. El chofer verá el
              retiro en su ruta.</p>
          </div>
        </div>

        <!-- Mensaje persistente por baja a 60 días (solo administrativo) -->
        <div v-if="bajasCliente > 0" class="debt-warning-banner is-critical">
          <Ban :size="18" class="warn-icon" />
          <div>
            <strong>Envase dado de baja por no retorno</strong>
            <p>{{ bajasCliente }} envase(s) de este cliente se dieron de baja tras 60 días. Exige su devolución antes de
              confirmar el nuevo pedido.</p>
          </div>
        </div>

        <div class="form-row">
          <div :class="['form-group', { 'has-error': errores.nombre }]">
            <label for="np-nombre">Nombre completo</label>
            <input id="np-nombre" v-model="form.nombre" type="text" placeholder="Ej: Carolina Valenzuela"
              autocomplete="name" :aria-invalid="!!errores.nombre"
              :aria-describedby="errores.nombre ? 'np-nombre-error' : undefined" @blur="validarCampo('nombre')"
              @input="limpiarSiCorrige('nombre')" />
            <span v-if="errores.nombre" id="np-nombre-error" class="field-error" role="alert">
              <CircleAlert :size="14" /> {{ errores.nombre }}
            </span>
          </div>
          <div :class="['form-group', { 'has-error': errores.telefono }]">
            <label for="np-telefono">Teléfono (WhatsApp)</label>
            <input id="np-telefono" v-model="form.telefono" type="tel" inputmode="tel" placeholder="+56 9 1234 5678"
              autocomplete="tel" :aria-invalid="!!errores.telefono"
              :aria-describedby="errores.telefono ? 'np-telefono-error' : 'np-telefono-hint'"
              @blur="onBlurTelefono" @input="limpiarSiCorrige('telefono')" />
            <span v-if="errores.telefono" id="np-telefono-error" class="field-error" role="alert">
              <CircleAlert :size="14" /> {{ errores.telefono }}
            </span>
            <span v-else id="np-telefono-hint" class="field-hint">Móvil chileno: +56 9 y 8 dígitos.</span>
          </div>
        </div>

        <div class="form-row">
          <div :class="['form-group', { 'has-error': errores.direccion }]" style="flex: 2;">
            <label for="np-direccion">Dirección de entrega</label>
            <input id="np-direccion" v-model="form.direccion" type="text" placeholder="Calle, número, depto"
              autocomplete="street-address" :aria-invalid="!!errores.direccion"
              :aria-describedby="errores.direccion ? 'np-direccion-error' : undefined"
              @blur="validarCampo('direccion')" @input="limpiarSiCorrige('direccion')" />
            <span v-if="errores.direccion" id="np-direccion-error" class="field-error" role="alert">
              <CircleAlert :size="14" /> {{ errores.direccion }}
            </span>
          </div>
          <div :class="['form-group', { 'has-error': errores.comuna }]" style="flex: 1;">
            <label for="np-comuna">Comuna</label>
            <select id="np-comuna" v-model="form.comuna" :aria-invalid="!!errores.comuna"
              :aria-describedby="errores.comuna ? 'np-comuna-error' : 'np-comuna-hint'"
              @change="validarCampo('comuna')">
              <option value="" disabled>Selecciona una comuna</option>
              <optgroup v-for="g in gruposComunas" :key="g.tramo"
                :label="g.recargo ? `${g.nombre} · delivery +${formatCLP(g.recargo)}` : `${g.nombre} · sin recargo`">
                <option v-for="c in g.comunas" :key="c" :value="c">{{ c }}</option>
              </optgroup>
            </select>
            <span v-if="errores.comuna" id="np-comuna-error" class="field-error" role="alert">
              <CircleAlert :size="14" /> {{ errores.comuna }}
            </span>
            <span v-else id="np-comuna-hint" class="field-hint">
              {{ recargo ? `Delivery +${formatCLP(recargo)}` : 'Sin recargo de delivery' }}
            </span>
          </div>
        </div>

        <!-- Cantidad por formato, lado a lado: 20 L y 10 L (precio del catálogo del servidor) -->
        <fieldset :class="['cantidades-grupo', { 'has-error': errores.cantidades }]">
          <legend>Cantidad de bidones</legend>
          <div class="cantidades-grid">
            <div v-for="f in formatos" :key="f.id" :class="['cantidad-formato', { activo: (form.cantidades[f.id] ?? 0) > 0 }]">
              <label :for="`np-cantidad-${f.litros}`" class="cantidad-titulo">
                <span class="formato-litros">{{ f.litros }} L</span>
                <span class="formato-precio font-mono">{{ formatCLP(f.precio) }} c/u</span>
              </label>
              <div class="stepper">
                <button type="button" class="stepper-btn" :disabled="!(form.cantidades[f.id] > 0)"
                  :aria-label="`Quitar un bidón de ${f.litros} L`" @click="sumar(f.id, -1)">−</button>
                <input :id="`np-cantidad-${f.litros}`" :value="form.cantidades[f.id] ?? 0" type="text"
                  inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off"
                  :aria-invalid="!!errores.cantidades"
                  :aria-describedby="errores.cantidades ? 'np-cantidad-error' : undefined"
                  @keydown="soloDigitos" @input="escribir(f.id, $event)" @focus="seleccionar"
                  @blur="normalizar(f.id, $event)" />
                <button type="button" class="stepper-btn" :disabled="(form.cantidades[f.id] ?? 0) >= 50"
                  :aria-label="`Agregar un bidón de ${f.litros} L`" @click="sumar(f.id, 1)">+</button>
              </div>
            </div>
          </div>
          <span v-if="errores.cantidades" id="np-cantidad-error" class="field-error" role="alert">
            <CircleAlert :size="14" /> {{ errores.cantidades }}
          </span>
          <span v-else-if="lineas.length > 1" class="field-hint">
            Se crean dos pedidos, uno por formato. El delivery se cobra una sola vez.
          </span>
          <span v-if="!formatos.length" class="field-error" role="alert">
            <CircleAlert :size="14" /> No hay formatos a la venta. Revisa el inventario.
          </span>
        </fieldset>

        <div class="form-row">
          <div class="form-group medio-pago">
            <label for="np-pago">Medio de pago</label>
            <select id="np-pago" v-model="form.medioPago">
              <option value="webpay">Link Webpay Plus</option>
              <option value="transferencia">Transferencia bancaria</option>
            </select>
          </div>
        </div>

        <div class="form-summary">
          <div v-for="l in lineas" :key="l.formato.id" class="summary-line">
            <span>{{ l.cantidad }} bidón(es) de {{ l.formato.litros }} L × {{ formatCLP(l.formato.precio) }}</span>
            <span class="font-mono">{{ formatCLP(l.cantidad * l.formato.precio) }}</span>
          </div>
          <div v-if="!lineas.length" class="summary-line">
            <span>Sin bidones</span>
            <span class="font-mono">{{ formatCLP(0) }}</span>
          </div>
          <div class="summary-line">
            <span>Delivery {{ form.comuna ? `· ${form.comuna}` : '' }}</span>
            <span class="font-mono">{{ recargo ? formatCLP(recargo) : 'Sin recargo' }}</span>
          </div>
          <div class="summary-line summary-total">
            <span>Total a pagar</span>
            <span class="total-highlight">{{ formatCLP(subtotal + recargo) }}</span>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" @click="emit('cerrar')" class="btn btn-secondary">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="guardando">
            {{ guardando ? 'Guardando…' : 'Crear pedido y generar cobro' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { AlertTriangle, Ban, CircleAlert } from 'lucide-vue-next';
import { appStore } from '../store/useAppStore';
import { notificar } from '../store/useToast';
import { formatCLP } from '../utils/formato';
import { buscarComuna, comunasPorTramo, recargoDelivery } from '../utils/comunas';
import { cantidadEntera, normalizarTelefono, validarCampoPedido, validarPedido } from '../utils/validacion';
import type { DatosPedidoForm, ErroresPedido } from '../utils/validacion';

const emit = defineEmits<{ cerrar: [] }>();

const gruposComunas = comunasPorTramo();

const clienteSeleccionadoId = ref('');
const guardando = ref(false);
const form = reactive({
  clienteId: '',
  nombre: '',
  telefono: '',
  direccion: '',
  comuna: 'Providencia',
  cantidades: {} as Record<string, number>, // bidones por formato (id del catálogo → cantidad entera)
  medioPago: 'webpay' as 'webpay' | 'transferencia'
});
const errores = reactive<ErroresPedido>({});

// Formatos a la venta (20 L primero); por omisión 2 bidones de 20 L y 0 de los demás
const formatos = computed(() => appStore.formatosActivos.value);
let iniciado = false;
watch(formatos, lista => {
  if (!iniciado && lista.length) {
    iniciado = true;
    const principal = lista.find(f => f.litros === 20) ?? lista[0];
    form.cantidades[principal.id] = form.cantidades[principal.id] ?? 2;
  }
  lista.forEach(f => (form.cantidades[f.id] = form.cantidades[f.id] ?? 0));
}, { immediate: true });

// Un pedido por formato con cantidad; el precio es referencial (el servidor lo fija desde su catálogo)
const lineas = computed(() => formatos.value
  .map(formato => ({ formato, cantidad: form.cantidades[formato.id] ?? 0 }))
  .filter(l => l.cantidad > 0));
const subtotal = computed(() => lineas.value.reduce((n, l) => n + l.cantidad * l.formato.precio, 0));
const recargo = computed(() => recargoDelivery(form.comuna));

// Entrada solo numérica: se ignoran puntos, comas, signos y la "e" de notación científica
function soloDigitos(e: KeyboardEvent) {
  if (e.key.length === 1 && !/\d/.test(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault();
}
function escribir(productoId: string, e: Event) {
  const input = e.target as HTMLInputElement;
  const n = cantidadEntera(input.value);
  form.cantidades[productoId] = n;
  // Al pegar "7,5" o "7.1" queda solo la parte entera escrita como dígitos
  if (input.value !== '' && input.value !== String(n)) input.value = String(n);
  // Sobre el máximo se avisa en el momento (no se recorta en silencio)
  if (n > 50) validarCampo('cantidades');
  else limpiarSiCorrige('cantidades');
}
function normalizar(productoId: string, e: Event) {
  (e.target as HTMLInputElement).value = String(form.cantidades[productoId] ?? 0);
  validarCampo('cantidades');
}
function sumar(productoId: string, delta: number) {
  form.cantidades[productoId] = Math.min(50, Math.max(0, (form.cantidades[productoId] ?? 0) + delta));
  limpiarSiCorrige('cantidades');
}
const seleccionar = (e: FocusEvent) => (e.target as HTMLInputElement).select();

const deudaCliente = computed(() => (form.clienteId ? appStore.retirosPendientesCliente(form.clienteId) : 0));
const bajasCliente = computed(() => (form.clienteId ? appStore.bajasNoRetornoCliente(form.clienteId) : 0));

function datosForm(): DatosPedidoForm {
  return {
    nombre: form.nombre,
    telefono: form.telefono,
    direccion: form.direccion,
    comuna: form.comuna,
    cantidades: formatos.value.map(f => form.cantidades[f.id] ?? 0)
  };
}

function validarCampo(campo: keyof DatosPedidoForm) {
  errores[campo] = validarCampoPedido(campo, datosForm());
}

// Mientras el usuario corrige un campo con error, el mensaje desaparece en cuanto el valor es válido
function limpiarSiCorrige(campo: keyof DatosPedidoForm) {
  if (errores[campo] && !validarCampoPedido(campo, datosForm())) {
    errores[campo] = undefined;
  }
}

function onBlurTelefono() {
  validarCampo('telefono');
  const normalizado = normalizarTelefono(form.telefono);
  if (normalizado) form.telefono = normalizado;
}

function onClienteSeleccionado() {
  const cli = appStore.state.clientes.find(c => c.id === clienteSeleccionadoId.value);
  if (!cli) {
    form.clienteId = '';
    return;
  }
  form.clienteId = cli.id;
  form.nombre = cli.nombre;
  form.telefono = cli.telefono;
  form.direccion = cli.direccion;
  // Normaliza al nombre del catálogo (ej: "santiago" → "Santiago Centro") para que el selector lo muestre
  form.comuna = buscarComuna(cli.comuna)?.nombre ?? '';
  if (cli.ultimoPedido) {
    // Repite cantidad y formato del último pedido si ese formato sigue a la venta
    const ultimo = cli.ultimoPedido.productoId ?? formatos.value.find(f => f.litros === 20)?.id;
    if (ultimo && formatos.value.some(f => f.id === ultimo)) {
      formatos.value.forEach(f => (form.cantidades[f.id] = 0));
      form.cantidades[ultimo] = Math.min(50, cli.ultimoPedido.cantidadBidones);
    }
  }
  (Object.keys(errores) as (keyof DatosPedidoForm)[]).forEach(k => (errores[k] = undefined));
}

async function guardar() {
  const resultado = validarPedido(datosForm());
  (['nombre', 'telefono', 'direccion', 'comuna', 'cantidades'] as const).forEach(k => {
    errores[k] = resultado[k];
  });

  const primerError = (['nombre', 'telefono', 'direccion', 'comuna', 'cantidades'] as const).find(k => resultado[k]);
  if (primerError) {
    // Lleva el foco al primer campo con error, sin ventanas emergentes
    await nextTick();
    const ids: Record<string, string> = {
      nombre: 'np-nombre', telefono: 'np-telefono', direccion: 'np-direccion', comuna: 'np-comuna',
      cantidades: `np-cantidad-${formatos.value[0]?.litros ?? 20}`
    };
    document.getElementById(ids[primerError])?.focus();
    return;
  }

  if (guardando.value || !lineas.value.length) return;
  guardando.value = true;
  try {
    const pedidos = await appStore.crearPedidos({
      clienteId: form.clienteId || undefined,
      nombre: form.nombre,
      telefono: form.telefono,
      direccion: form.direccion,
      comuna: form.comuna,
      lineas: lineas.value.map(l => ({ productoId: l.formato.id, cantidad: l.cantidad })),
      medioPago: form.medioPago
    });
    const codigos = pedidos.map(p => p.codigo).join(' y ');
    const texto = pedidos.length > 1 ? `Pedidos ${codigos} creados` : `Pedido ${codigos} creado`;
    if (pedidos.some(p => p.requiereAutorizacion)) {
      notificar(`${texto}. El cliente tiene envases no retornados: lo autoriza el administrativo.`, 'info', 6000);
    } else {
      notificar(`${texto}. Promesa al cliente: "Su pedido será entregado mañana".`, 'exito');
    }
    emit('cerrar');
  } catch (err) {
    notificar((err as Error).message, 'error', 6000);
  } finally {
    guardando.value = false;
  }
}
</script>

<style scoped>
.modal-form {
  padding: 26px 30px 0;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.modal-form .modal-footer {
  margin: 4px -30px 0;
}

.debt-warning-banner {
  display: flex;
  gap: 12px;
  background: var(--zun-ambar-light);
  border: 1px solid rgba(245, 158, 11, 0.4);
  border-radius: var(--radius-sm);
  padding: 14px 18px;
  font-size: 0.84rem;
  color: #92400e;
}

.debt-warning-banner.is-critical {
  background: var(--zun-rojo-light);
  border-color: rgba(255, 38, 42, 0.35);
  color: #991b1b;
}

.warn-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.form-summary {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--zun-blanco-sutil);
  border: 1px solid var(--zun-border);
  padding: 16px 22px;
  border-radius: var(--radius-sm);
}

.summary-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 0.88rem;
  color: var(--zun-gris-dark);
}

.summary-total {
  padding-top: 8px;
  margin-top: 2px;
  border-top: 1px solid var(--zun-border);
  font-weight: 700;
  color: var(--zun-negro);
}

.total-highlight {
  font-size: 1.4rem;
  color: var(--zun-negro);
  font-family: var(--font-mono);
  font-weight: 800;
}

.cantidades-grupo {
  border: 0;
  padding: 0;
  margin: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cantidades-grupo legend {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--zun-gris-dark);
  margin-bottom: 8px;
}

.cantidades-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
}

/* Una tarjeta por formato: título con precio y contador − / + */
.cantidad-formato {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px 10px 16px;
  border: 1px solid var(--zun-border);
  border-radius: var(--radius-sm);
  background: var(--zun-blanco);
  transition: border-color 0.15s, background-color 0.15s;
}

.cantidad-formato.activo {
  border-color: var(--acento);
  background: var(--acento-suave);
}

.cantidades-grupo.has-error .cantidad-formato {
  border-color: var(--zun-rojo);
}

.cantidad-titulo {
  display: flex;
  flex-direction: column;
  gap: 2px;
  cursor: pointer;
}

.stepper {
  display: flex;
  align-items: center;
  gap: 4px;
}

.stepper input {
  width: 48px;
  height: 36px;
  padding: 0;
  text-align: center;
  font-family: var(--font-mono);
  font-size: 1rem;
  font-weight: 700;
  border: 1px solid var(--zun-border);
  border-radius: 6px;
  background: var(--zun-blanco);
  color: var(--zun-negro);
}

.stepper input:focus-visible {
  outline: 2px solid var(--acento);
  outline-offset: 1px;
}

.stepper-btn {
  width: 32px;
  height: 36px;
  border: 1px solid var(--zun-border);
  border-radius: 6px;
  background: var(--zun-blanco);
  color: var(--zun-negro);
  font-size: 1.1rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
}

.stepper-btn:hover:not(:disabled) {
  border-color: var(--acento);
  color: var(--acento);
}

.stepper-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.medio-pago {
  max-width: 280px;
}

.formato-litros {
  font-weight: 800;
  font-size: 1.05rem;
  color: var(--zun-negro);
}

.formato-precio {
  font-size: 0.85rem;
  color: var(--zun-gris);
}

@media (max-width: 640px) {
  .modal-form {
    padding: 20px 18px 0;
  }

  .modal-form .modal-footer {
    margin: 4px -18px 0;
    padding: 16px 18px;
  }
}
</style>
