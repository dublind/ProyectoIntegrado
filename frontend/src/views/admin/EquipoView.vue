<template>
  <div class="equipo">
    <p class="intro">
      Solo el dueño crea y desactiva choferes. Desde el teléfono se hace igual que en el computador.
    </p>

    <button type="button" class="btn btn-primary btn-bloque" @click="abrirCrear">
      <UserPlus :size="18" /> Nuevo chofer
    </button>

    <form v-if="modo" ref="formEl" class="card formulario" @submit.prevent="guardar">
      <h2>{{ tituloFormulario }}</h2>
      <p v-if="modo === 'crear'" class="ayuda">
        El chofer entra a la app con este usuario y esta clave.
      </p>

      <div v-if="modo === 'crear'" class="form-group">
        <label for="eq-usuario">Usuario</label>
        <input
          id="eq-usuario"
          v-model="form.username"
          required
          maxlength="32"
          autocapitalize="none"
          autocomplete="off"
          spellcheck="false"
          placeholder="ej: pedro.soto"
          enterkeyhint="next"
        />
        <span class="field-hint">Minúsculas, números, punto o guion. Sin espacios.</span>
      </div>

      <div v-else class="usuario-fijo">
        <span class="field-hint">Usuario</span>
        <strong>{{ elegido?.username }}</strong>
      </div>

      <div v-if="modo !== 'clave'" class="form-group">
        <label for="eq-nombre">Nombre</label>
        <input
          id="eq-nombre"
          v-model="form.nombre"
          required
          maxlength="100"
          autocomplete="name"
          placeholder="Nombre y apellido"
          enterkeyhint="next"
        />
      </div>

      <div v-if="modo !== 'nombre'" class="form-group">
        <label for="eq-clave">Clave</label>
        <input
          id="eq-clave"
          v-model="form.password"
          required
          type="password"
          minlength="10"
          maxlength="200"
          autocomplete="new-password"
          enterkeyhint="done"
        />
        <span class="field-hint">Mínimo 10 caracteres.</span>
      </div>

      <p v-if="error" class="field-error" role="alert">{{ error }}</p>

      <div class="form-acciones">
        <button type="button" class="btn btn-secondary btn-bloque" @click="cerrarFormulario">
          Cancelar
        </button>
        <button class="btn btn-primary btn-bloque" :disabled="ocupado">
          {{ ocupado ? 'Guardando…' : 'Guardar' }}
        </button>
      </div>
    </form>

    <p v-if="cargando" class="ayuda">Cargando choferes…</p>
    <p v-else-if="!lista.length" class="card vacio">
      Aún no hay choferes. Crea el primero para asignarlo a un furgón.
    </p>

    <section class="card ventas">
      <h2>Cuenta de ventas</h2>
      <p class="ayuda">
        Restablece la clave de quien coordina pedidos. No hace falta la clave anterior.
        Las sesiones abiertas de esa cuenta se cierran.
      </p>
      <p v-if="!ventas.length" class="ayuda">No hay cuenta de ventas.</p>
      <article v-for="v in ventas" :key="v.username" class="venta">
        <div>
          <strong>{{ v.nombre }}</strong>
          <span class="usuario">{{ v.username }}</span>
        </div>
        <button type="button" class="btn btn-secondary btn-bloque" @click="abrirVentas(v)">
          Restablecer clave
        </button>
      </article>
      <form v-if="ventaElegida" class="formulario" @submit.prevent="guardarVentas">
        <p class="ayuda">Nueva clave para <strong>{{ ventaElegida.nombre }}</strong>. Mínimo 10 caracteres.</p>
        <div class="form-group">
          <label for="eq-ventas-clave">Clave nueva</label>
          <input
            id="eq-ventas-clave"
            v-model="claveVentas"
            required
            type="password"
            minlength="10"
            maxlength="200"
            autocomplete="new-password"
          />
        </div>
        <p v-if="errorVentas" class="field-error" role="alert">{{ errorVentas }}</p>
        <div class="form-acciones">
          <button type="button" class="btn btn-secondary btn-bloque" @click="cerrarVentas">Cancelar</button>
          <button class="btn btn-primary btn-bloque" :disabled="ocupado">
            {{ ocupado ? 'Guardando…' : 'Guardar clave' }}
          </button>
        </div>
      </form>
    </section>

    <article v-for="c in lista" :key="c.username" class="card chofer-card">
      <div class="chofer-head">
        <div class="chofer-id">
          <strong>{{ c.nombre }}</strong>
          <span class="usuario">{{ c.username }}</span>
        </div>
        <span :class="['badge', c.activo ? 'badge-success' : 'badge-neutral']">
          {{ c.activo ? 'Activo' : 'Inactivo' }}
        </span>
      </div>
      <div class="acciones">
        <button type="button" class="btn btn-secondary btn-bloque" @click="abrirNombre(c)">
          Editar nombre
        </button>
        <button type="button" class="btn btn-secondary btn-bloque" @click="abrirClave(c)">
          Cambiar clave
        </button>
        <button
          v-if="c.activo"
          type="button"
          class="btn btn-danger-outline btn-bloque"
          @click="confirmar = c"
        >
          Desactivar
        </button>
        <button
          v-else
          type="button"
          class="btn btn-secondary btn-bloque"
          :disabled="ocupado"
          @click="activar(c)"
        >
          Activar
        </button>
      </div>
    </article>

    <div v-if="confirmar" class="modal-overlay hoja" @click.self="confirmar = null">
      <div
        class="modal-content modal-sm hoja-caja"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="eq-baja"
      >
        <div class="modal-header">
          <h3 id="eq-baja">Desactivar chofer</h3>
        </div>
        <div class="modal-body">
          <p>
            <strong>{{ confirmar.nombre }}</strong> no podrá iniciar sesión.
          </p>
          <p>Las rutas que ya hizo se conservan.</p>
        </div>
        <div class="modal-footer hoja-acciones">
          <button type="button" class="btn btn-secondary btn-bloque" @click="confirmar = null">
            Cancelar
          </button>
          <button
            type="button"
            class="btn btn-accent-red btn-bloque"
            :disabled="ocupado"
            @click="desactivar"
          >
            {{ ocupado ? 'Desactivando…' : 'Desactivar chofer' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { UserPlus } from 'lucide-vue-next';
import { appStore, type ChoferCuenta, type VentaCuenta } from '../../store/useAppStore';
import { notificar } from '../../store/useToast';

const lista = ref<ChoferCuenta[]>([]);
const cargando = ref(true);
const ocupado = ref(false);
const error = ref('');
const modo = ref<null | 'crear' | 'nombre' | 'clave'>(null);
const elegido = ref<ChoferCuenta | null>(null);
const confirmar = ref<ChoferCuenta | null>(null);
const formEl = ref<HTMLFormElement | null>(null);
const form = ref({ username: '', nombre: '', password: '' });
const ventas = ref<VentaCuenta[]>([]);
const ventaElegida = ref<VentaCuenta | null>(null);
const claveVentas = ref('');
const errorVentas = ref('');

const tituloFormulario = computed(() => {
  if (modo.value === 'nombre') return 'Editar nombre';
  if (modo.value === 'clave') return 'Cambiar clave';
  return 'Nuevo chofer';
});

async function cargar() {
  const [choferes, cuentas] = await Promise.all([appStore.listarChoferes(), appStore.listarVentas()]);
  lista.value = choferes;
  ventas.value = cuentas;
}

function abrirVentas(cuenta: VentaCuenta) {
  ventaElegida.value = cuenta;
  claveVentas.value = '';
  errorVentas.value = '';
}

function cerrarVentas() {
  ventaElegida.value = null;
  claveVentas.value = '';
  errorVentas.value = '';
}

async function guardarVentas() {
  if (!ventaElegida.value) return;
  ocupado.value = true;
  errorVentas.value = '';
  try {
    await appStore.restablecerClaveVentas(ventaElegida.value.username, claveVentas.value);
    notificar('Clave restablecida. Avísela por un medio privado.', 'exito');
    cerrarVentas();
  } catch (err) {
    errorVentas.value = (err as Error).message;
  } finally {
    ocupado.value = false;
  }
}

cargar()
  .catch((err) => notificar((err as Error).message, 'error'))
  .finally(() => {
    cargando.value = false;
  });

function enfocarFormulario() {
  nextTick(() => formEl.value?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}

function abrirCrear() {
  modo.value = 'crear';
  elegido.value = null;
  error.value = '';
  form.value = { username: '', nombre: '', password: '' };
  enfocarFormulario();
}

function abrirNombre(c: ChoferCuenta) {
  modo.value = 'nombre';
  elegido.value = c;
  error.value = '';
  form.value = { username: c.username, nombre: c.nombre, password: '' };
  enfocarFormulario();
}

function abrirClave(c: ChoferCuenta) {
  modo.value = 'clave';
  elegido.value = c;
  error.value = '';
  form.value = { username: c.username, nombre: c.nombre, password: '' };
  enfocarFormulario();
}

function cerrarFormulario() {
  modo.value = null;
  error.value = '';
}

async function guardar() {
  ocupado.value = true;
  error.value = '';
  try {
    if (modo.value === 'crear') {
      await appStore.crearChofer(form.value);
      notificar('Chofer creado. Ya puede iniciar sesión.', 'exito');
    } else if (modo.value === 'nombre' && elegido.value) {
      await appStore.editarChofer(elegido.value.username, { nombre: form.value.nombre });
      notificar('Nombre actualizado.', 'exito');
    } else if (modo.value === 'clave' && elegido.value) {
      await appStore.editarChofer(elegido.value.username, { password: form.value.password });
      notificar('Clave actualizada.', 'exito');
    }
    modo.value = null;
    await cargar();
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    ocupado.value = false;
  }
}

async function desactivar() {
  const c = confirmar.value;
  if (!c) return;
  ocupado.value = true;
  try {
    await appStore.desactivarChofer(c.username);
    confirmar.value = null;
    notificar(`${c.nombre} ya no puede iniciar sesión.`, 'info');
    await cargar();
  } catch (err) {
    notificar((err as Error).message, 'error');
  } finally {
    ocupado.value = false;
  }
}

async function activar(c: ChoferCuenta) {
  ocupado.value = true;
  try {
    await appStore.activarChofer(c.username);
    notificar(`${c.nombre} puede volver a iniciar sesión.`, 'exito');
    await cargar();
  } catch (err) {
    notificar((err as Error).message, 'error');
  } finally {
    ocupado.value = false;
  }
}
</script>

<style scoped>
.equipo {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 640px;
  min-width: 0;
}

.ventas {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ventas h2 {
  margin: 0;
  font-size: 1.05rem;
}

.venta {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.venta > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.intro,
.ayuda {
  color: var(--zun-gris-dark);
  font-size: 0.92rem;
  line-height: 1.45;
}

.formulario h2 {
  font-size: 1.15rem;
  margin-bottom: 6px;
}

.formulario {
  display: flex;
  flex-direction: column;
  gap: 14px;
  scroll-margin-top: 12px;
}

.formulario input {
  width: 100%;
  min-height: 48px;
  font-size: 16px;
  padding: 12px 14px;
}

.usuario-fijo {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.usuario-fijo strong {
  font-family: var(--font-mono);
  font-size: 1rem;
}

.form-acciones,
.acciones,
.hoja-acciones {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.btn-bloque {
  width: 100%;
  min-height: 48px;
}

.vacio {
  color: var(--zun-gris-dark);
}

.chofer-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.chofer-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.chofer-id {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.chofer-id strong {
  font-size: 1.05rem;
  overflow-wrap: anywhere;
}

.usuario {
  font-family: var(--font-mono);
  font-size: 0.85rem;
  color: var(--zun-gris);
  overflow-wrap: anywhere;
}

.hoja {
  z-index: 1200;
}

.hoja-caja p + p {
  margin-top: 8px;
}

.modal-footer.hoja-acciones {
  flex-direction: column;
  align-items: stretch;
}

@media (max-width: 640px) {
  .hoja {
    align-items: flex-end;
    padding: 0;
  }

  .hoja-caja {
    width: 100%;
    max-width: none;
    max-height: none;
    overflow: visible;
    border-radius: 18px 18px 0 0;
  }

  .hoja-caja .modal-header,
  .hoja-caja .modal-body,
  .hoja-caja .modal-footer {
    padding-left: 16px;
    padding-right: 16px;
  }

  .hoja-caja .modal-header {
    padding-top: 16px;
    padding-bottom: 12px;
  }

  .hoja-caja .modal-body {
    padding-top: 14px;
    padding-bottom: 8px;
  }

  .hoja-caja .modal-footer {
    padding-top: 12px;
    padding-bottom: calc(12px + env(safe-area-inset-bottom));
  }
}

@media (min-width: 720px) {
  .form-acciones,
  .acciones {
    flex-direction: row;
    flex-wrap: wrap;
  }

  .form-acciones .btn-bloque,
  .acciones .btn-bloque {
    width: auto;
    flex: 1 1 140px;
  }
}
</style>
