<template>
  <span class="cambiar-clave">
    <button type="button" :class="compacto ? 'btn-clave' : 'btn btn-secondary'" @click="abrir">
      Cambiar mi clave
    </button>
    <Teleport to="body">
      <div v-if="abierto" class="modal-overlay" @click.self="cerrar">
    <form class="modal-content clave-modal" role="dialog" aria-modal="true" aria-labelledby="titulo-clave" @submit.prevent="guardar">
      <div class="modal-header">
        <h2 id="titulo-clave">Cambiar mi clave</h2>
        <button type="button" class="btn-close" aria-label="Cerrar" @click="cerrar">&times;</button>
      </div>
      <div class="modal-body">
        <p class="ayuda">Mínimo 10 caracteres. Las otras sesiones de esta cuenta se cierran. Esta sesión sigue abierta.</p>
        <div class="form-group">
          <label for="clave-actual">Clave actual</label>
          <input id="clave-actual" v-model="actual" required type="password" autocomplete="current-password" maxlength="200" />
        </div>
        <div class="form-group">
          <label for="clave-nueva">Clave nueva</label>
          <input id="clave-nueva" v-model="nueva" required type="password" minlength="10" maxlength="200" autocomplete="new-password" />
        </div>
        <div class="form-group">
          <label for="clave-repetir">Repetir clave nueva</label>
          <input id="clave-repetir" v-model="repetir" required type="password" minlength="10" maxlength="200" autocomplete="new-password" />
        </div>
        <p v-if="error" class="field-error" role="alert">{{ error }}</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" @click="cerrar">Cancelar</button>
        <button class="btn btn-primary" :disabled="ocupado">{{ ocupado ? 'Guardando…' : 'Guardar clave' }}</button>
      </div>
      </form>
      </div>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { appStore } from '../store/useAppStore';
import { notificar } from '../store/useToast';

defineProps<{ compacto?: boolean }>();

const abierto = ref(false);
const ocupado = ref(false);
const error = ref('');
const actual = ref('');
const nueva = ref('');
const repetir = ref('');

function limpiar() {
  actual.value = '';
  nueva.value = '';
  repetir.value = '';
  error.value = '';
}

function abrir() {
  limpiar();
  abierto.value = true;
}

function cerrar() {
  abierto.value = false;
  limpiar();
}

async function guardar() {
  error.value = '';
  if (nueva.value !== repetir.value) {
    error.value = 'La clave nueva no coincide.';
    return;
  }
  ocupado.value = true;
  try {
    await appStore.cambiarMiClave(actual.value, nueva.value);
    cerrar();
    notificar('Clave actualizada. Las otras sesiones de esta cuenta se cerraron.', 'exito');
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    ocupado.value = false;
  }
}
</script>

<style scoped>
.cambiar-clave {
  display: inline;
}

.btn-clave {
  border: none;
  background: transparent;
  color: var(--zun-gris-dark);
  font-size: 0.75rem;
  font-weight: 700;
  padding: 4px 0;
  cursor: pointer;
  text-align: left;
}

.btn-clave:hover {
  color: var(--zun-negro);
}

.clave-modal {
  max-width: 440px;
}

.ayuda {
  margin: 0 0 14px;
  font-size: 0.88rem;
  color: var(--zun-gris);
}
</style>
