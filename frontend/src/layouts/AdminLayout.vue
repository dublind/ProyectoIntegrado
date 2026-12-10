<template>
  <div class="admin-shell">
    <!-- Barra lateral de navegación (en móvil pasa a barra inferior) -->
    <aside class="sidebar">
      <RouterLink to="/indicadores" class="brand">
        <img :src="logoMarca" alt="" class="brand-logo" width="40" height="40" />
        <span class="brand-text">
          <span class="brand-title">AguaMantra</span>
          <span class="brand-sub">Gestión y reparto</span>
        </span>
      </RouterLink>

      <nav class="side-nav" aria-label="Módulos del panel">
        <span class="nav-section">Operación</span>
        <RouterLink v-for="item in navItems" :key="item.to" :to="item.to" class="side-link">
          <component :is="item.icon" :size="18" class="side-icon" />
          <span class="side-label label-desk">{{ item.label }}</span>
          <span class="side-label label-movil">{{ item.corto }}</span>
          <span v-if="item.badge && item.badge.value > 0" :class="['side-badge', item.badgeClass]">
            {{ item.badge.value }}
          </span>
        </RouterLink>

        <span v-if="session.user?.rol === 'administrador'" class="nav-section">Terreno</span>
        <RouterLink v-if="session.user?.rol === 'administrador'" to="/equipo" class="side-link">
          <Users :size="18" class="side-icon" />
          <span class="side-label">Equipo</span>
        </RouterLink>
        <RouterLink v-if="session.user?.rol === 'administrador'" to="/chofer" class="side-link side-link-driver">
          <Smartphone :size="18" class="side-icon" />
          <span class="side-label label-long">App del chofer</span>
          <span class="side-label label-short">Chofer</span>
          <span v-if="paradasPendientes > 0" class="side-badge badge-live">{{ paradasPendientes }}</span>
        </RouterLink>
      </nav>

      <div class="side-footer">
        <div class="profile-avatar">{{ usuario.iniciales }}</div>
        <div class="profile-info">
          <span class="profile-name">{{ usuario.nombre }}</span>
          <span class="profile-role">{{ usuario.rol }}</span>
          <CambiarClave compacto />
        </div>
        <button type="button" class="logout-btn" title="Cerrar sesión" aria-label="Cerrar sesión" @click="salir">
          <LogOut :size="16" />
        </button>
      </div>
    </aside>

    <div class="main-column">
      <header class="topbar">
        <div class="topbar-title">
          <h1>{{ route.meta.title }}</h1>
          <p>{{ route.meta.descripcion }}</p>
        </div>
        <button type="button" class="avisos-btn" @click="mostrarAvisos = true"
          :aria-label="`Avisos internos, ${avisosNoLeidos} sin leer`">
          <Bell :size="16" />
          <span class="avisos-label">Avisos</span>
          <span v-if="avisosNoLeidos > 0" class="avisos-count">{{ avisosNoLeidos }}</span>
        </button>
        <span class="live-pill" title="Se actualiza cada pocos segundos con lo que registra el chofer">
          <span class="live-dot"></span> En vivo
        </span>
        <RouterLink to="/inventario" :class="['audit-pill', { fail: !appStore.auditoria.value.ok }]"
          :title="appStore.auditoria.value.ok ? 'Todos los módulos cuadran' : 'Hay un descuadre: revisa Inventario'">
          {{ appStore.auditoria.value.ok ? 'Cuadratura OK' : 'Descuadre' }}
        </RouterLink>
        <span class="clave-movil"><CambiarClave compacto /></span>
        <button type="button" class="logout-btn logout-mobile" title="Cerrar sesión" aria-label="Cerrar sesión" @click="salir">
          <LogOut :size="16" />
        </button>
        <RouterLink to="/inventario" class="stock-pill" title="Ecuación de cuadratura continua de stock">
          <span class="stock-dot"></span>
          <span class="stock-label">Stock total</span>
          <strong>{{ appStore.totalStockContinuo.value }}</strong>
          <span class="stock-breakdown">{{ appStore.state.inventario.llenosCentral }} disponibles · {{
            appStore.state.inventario.enTransito }} en ruta</span>
        </RouterLink>
      </header>

      <!-- Avisos internos de rotura (PBI 68) -->
      <div v-if="mostrarAvisos" class="modal-overlay" @click.self="mostrarAvisos = false">
        <section class="modal-content avisos-modal" role="dialog" aria-modal="true" aria-labelledby="avisos-title">
          <div class="modal-header">
            <h2 id="avisos-title">Avisos internos</h2>
            <button type="button" class="btn-close" aria-label="Cerrar" @click="mostrarAvisos = false">&times;</button>
          </div>
          <div class="modal-body">
          <p class="avisos-nota">Avisos internos guardados en el servidor. Los mensajes a clientes salen por WhatsApp
            cuando esté configurado.</p>
          <div v-if="appStore.state.notificacionesInternas.length" class="avisos-lista">
            <article v-for="n in appStore.state.notificacionesInternas" :key="n.id"
              :class="['aviso', { leido: n.leida }]">
              <div class="aviso-head">
                <span :class="['badge', n.destinatario === 'administrador' ? 'badge-primary' : 'badge-warning']">
                  Para {{ n.destinatario === 'administrador' ? 'administración' : 'oficina' }}{{ n.clienteNombre ? ` · ${n.clienteNombre}` : '' }}
                </span>
                <span class="text-xs text-muted">{{ n.fecha ? formatFechaCorta(n.fecha) : '' }}</span>
              </div>
              <strong>{{ n.titulo }}</strong>
              <p>{{ n.mensaje }}</p>
              <button type="button" class="btn btn-secondary btn-sm" @click="marcarLeido(n.id)">Marcar como leído</button>
            </article>
          </div>
          <p v-else class="text-sm text-muted">No hay avisos pendientes.</p>
          </div>
        </section>
      </div>

      <main class="workspace">
        <FlujoDelDia class="flujo-bar" />
        <RouterView v-slot="{ Component }">
          <Transition name="fade-view" mode="out-in">
            <component :is="Component" />
          </Transition>
        </RouterView>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { cerrarSesion, ETIQUETA_ROL, session } from '../store/useSession';
import logoMarca from '../assets/aguamantra-marca.jpg';
import { Bell, LogOut, ClipboardList, LayoutDashboard, MapPinned, Smartphone, Truck, Users, Warehouse } from 'lucide-vue-next';
import FlujoDelDia from '../components/FlujoDelDia.vue';
import CambiarClave from '../components/CambiarClave.vue';
import { appStore } from '../store/useAppStore';
import { notificar } from '../store/useToast';
import { formatFechaCorta } from '../utils/formato';

const route = useRoute();

const mostrarAvisos = ref(false);
const avisosNoLeidos = computed(() => appStore.state.notificacionesInternas.filter(n => !n.leida).length);

async function marcarLeido(id: string) {
  try {
    await appStore.marcarNotificacionLeida(id);
  } catch (err) {
    notificar((err as Error).message, 'error');
  }
}

// Lo que el chofer registra en su app (en su teléfono) aparece aquí en la siguiente lectura
appStore.alRecibirActividadRemota(nuevas => {
  nuevas.filter(a => a.origen === 'chofer').reverse().forEach(a => {
    notificar(`Chofer: ${a.texto}`, a.tipo === 'error' ? 'error' : a.tipo === 'exito' ? 'exito' : 'info', 5000);
  });
});

const pedidosPorCobrar = computed(() => appStore.state.pedidos.filter(p => p.estado === 'pendiente_pago').length);
const pedidosPorDespachar = computed(() => appStore.state.pedidos.filter(p => p.estado === 'pagado').length);
const alertasInventario = computed(() => appStore.registrosPendientes.value.length);
const paradasPendientes = computed(() => appStore.paradasDeHoy.value.filter(p => p.estado === 'en_despacho' || p.estado === 'programado').length);

const navItems = [
  { to: '/indicadores', label: 'Indicadores', corto: 'Inicio', icon: LayoutDashboard },
  { to: '/pedidos', label: 'Pedidos', corto: 'Pedidos', icon: ClipboardList, badge: pedidosPorCobrar, badgeClass: 'badge-warn' },
  { to: '/despacho', label: 'Planificación', corto: 'Plan', icon: Truck, badge: pedidosPorDespachar, badgeClass: '' },
  { to: '/inventario', label: 'Inventario', corto: 'Stock', icon: Warehouse, badge: alertasInventario, badgeClass: 'badge-warn' },
  { to: '/seguimiento', label: 'Seguimiento', corto: 'Mapa', icon: MapPinned }
];

// Usuario con sesión iniciada en el backend
const usuario = computed(() => {
  const u = session.user;
  const nombre = u?.nombre ?? '';
  const iniciales = nombre.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  return { nombre, rol: u ? ETIQUETA_ROL[u.rol] : '', iniciales };
});

const router = useRouter();
async function salir() {
  await cerrarSesion();
  await router.replace('/login');
}
</script>

<style scoped>
.admin-shell {
  display: grid;
  grid-template-columns: 248px 1fr;
  min-height: 100vh;
  background: var(--bg-main);
}

/* ==========================================================================
   SIDEBAR
   ========================================================================== */
.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--zun-blanco);
  border-right: 1px solid var(--zun-border);
  padding: 22px 16px;
  gap: 26px;
}

/* Franja con el cielo del logo */
.sidebar::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--am-cielo);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 8px;
  text-decoration: none;
}

.brand-logo {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  object-fit: cover;
  flex-shrink: 0;
  box-shadow: 0 0 0 2px var(--zun-blanco), 0 0 0 3px var(--am-hielo);
  transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.4s ease;
}

.brand:hover .brand-logo {
  transform: rotate(-4deg) scale(1.05);
  box-shadow: 0 0 0 2px var(--zun-blanco), 0 0 0 3px var(--am-cian);
}

.brand-text {
  display: flex;
  flex-direction: column;
}

.brand-title {
  font-family: var(--font-marca);
  font-size: 1.22rem;
  font-weight: 700;
  color: var(--am-noche);
  letter-spacing: -0.01em;
  line-height: 1.1;
}

.brand-sub {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--zun-gris);
}

.side-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
}

.nav-section {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--zun-gris-medium);
  padding: 14px 12px 6px;
}

.side-link {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  color: var(--zun-gris-dark);
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none;
  border: 1px solid transparent;
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.side-link:hover {
  color: var(--acento);
  border-color: var(--acento);
  box-shadow: 2px 2px 0 var(--acento);
  transform: translate(-1px, -1px);
}

.side-link.router-link-active {
  background: var(--am-noche);
  color: #ffffff;
  border-color: var(--am-noche);
  box-shadow: inset 3px 0 0 var(--am-hielo);
}

.side-icon {
  flex-shrink: 0;
}

.side-label {
  flex: 1;
}

.label-short,
.label-movil {
  display: none;
}

.side-badge {
  min-width: 22px;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  text-align: center;
  background: var(--zun-negro);
  color: #ffffff;
}

.side-link.router-link-active .side-badge {
  background: #ffffff;
  color: var(--zun-negro);
}

.side-badge.badge-warn {
  background: var(--zun-rojo);
  color: #ffffff;
}

.side-badge.badge-live {
  background: var(--zun-verde);
  color: #ffffff;
}

.side-footer {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 10px 0;
  border-top: 1px solid var(--zun-border);
}

.profile-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--zun-blanco-sutil);
  border: 1px solid var(--zun-border);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-weight: 700;
  font-size: 0.78rem;
  color: var(--zun-negro);
  flex-shrink: 0;
}

.profile-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.clave-movil {
  display: none;
}

.logout-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--zun-border);
  border-radius: 50%;
  background: var(--zun-blanco);
  color: var(--zun-gris-dark);
  cursor: pointer;
  flex-shrink: 0;
}

.logout-mobile {
  display: none;
}

.logout-btn:hover {
  color: var(--zun-rojo);
  border-color: var(--zun-rojo);
}

.profile-name {
  font-size: 0.85rem;
  font-weight: 800;
  color: var(--zun-negro);
}

.profile-role {
  font-size: 0.72rem;
  color: var(--zun-gris);
}

/* ==========================================================================
   COLUMNA PRINCIPAL
   ========================================================================== */
.main-column {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 32px;
  background: rgba(249, 250, 255, 0.92);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--zun-border);
}

.topbar-title h1 {
  font-family: var(--font-display);
  font-size: 1.45rem;
  font-weight: 800;
  color: var(--zun-negro);
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.topbar-title p {
  font-size: 0.84rem;
  color: var(--zun-gris);
}

.topbar-title {
  flex: 1;
  min-width: 0;
}

.live-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  color: #065f46;
  white-space: nowrap;
}

.live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--zun-verde);
  box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.6);
  animation: live 1.8s infinite;
}

@keyframes live {
  70% { box-shadow: 0 0 0 7px rgba(16, 185, 129, 0); }
  100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
}

.audit-pill {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--zun-verde-light);
  color: #065f46;
  border: 1px solid rgba(16, 185, 129, 0.3);
  text-decoration: none;
  white-space: nowrap;
}

.audit-pill.fail {
  background: var(--zun-rojo);
  color: #ffffff;
  border-color: var(--zun-rojo);
}

.avisos-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--zun-border);
  border-radius: var(--radius-pill);
  background: var(--zun-blanco);
  color: var(--zun-text);
  font-size: 0.78rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}

.avisos-btn:hover {
  border-color: var(--acento);
}

.avisos-count {
  min-width: 18px;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--zun-rojo);
  color: #ffffff;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  text-align: center;
}

.avisos-modal {
  max-width: 640px;
}

.avisos-nota {
  margin-bottom: 14px;
  padding: 10px 14px;
  border-radius: var(--radius-sm);
  background: var(--zun-ambar-light);
  color: #78350f;
  font-size: 0.8rem;
}

.avisos-lista {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.aviso {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--zun-border);
  border-radius: var(--radius-sm);
  background: var(--zun-blanco);
}

.aviso.leido {
  opacity: 0.7;
}

.aviso p {
  color: var(--zun-gris-dark);
  font-size: 0.84rem;
}

.aviso-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.flujo-bar {
  margin-bottom: 22px;
}

.stock-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--zun-blanco);
  border: 1px solid var(--zun-border);
  padding: 8px 16px;
  border-radius: var(--radius-pill);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--zun-text);
  text-decoration: none;
  white-space: nowrap;
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.stock-pill:hover {
  border-color: var(--acento);
  box-shadow: 2px 2px 0 var(--acento);
  transform: translate(-1px, -1px);
}

.stock-dot {
  width: 9px;
  height: 9px;
  background: var(--zun-verde);
  border-radius: 50%;
}

.stock-pill strong {
  color: var(--zun-negro);
}

.stock-breakdown {
  color: var(--zun-gris);
  font-size: 0.74rem;
}

.alert-banner {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 20px 32px 0;
  padding: 14px 18px;
  background: var(--zun-ambar-light);
  border: 1px solid rgba(245, 158, 11, 0.4);
  border-radius: var(--radius-sm);
  color: #78350f;
  font-size: 0.86rem;
}

.alert-text {
  flex: 1;
}

.workspace {
  flex: 1;
  width: 100%;
  max-width: 1320px;
  margin: 0 auto;
  padding: 28px 32px 48px;
}

.fade-view-enter-active,
.fade-view-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.fade-view-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.fade-view-leave-to {
  opacity: 0;
}

/* ==========================================================================
   RESPONSIVE: barra inferior tipo app en pantallas angostas
   ========================================================================== */
@media (max-width: 900px) {
  .admin-shell {
    grid-template-columns: minmax(0, 1fr);
    overflow-x: hidden;
  }

  .main-column,
  .workspace,
  .flujo-bar {
    min-width: 0;
    max-width: 100%;
  }

  .sidebar {
    position: fixed;
    top: auto;
    bottom: 0;
    left: 0;
    right: 0;
    height: auto;
    z-index: 200;
    flex-direction: row;
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
    border-right: none;
    border-top: 1px solid var(--zun-border);
    gap: 0;
  }

  .brand,
  .side-footer,
  .nav-section {
    display: none;
  }

  .side-nav {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 0;
    width: 100%;
    min-width: 0;
  }

  .side-link {
    position: relative;
    flex-direction: column;
    gap: 3px;
    padding: 6px 2px;
    flex: 1 1 0;
    min-width: 0;
    min-height: 52px;
    justify-content: center;
    font-size: 0.62rem;
    text-align: center;
  }

  .side-link:hover {
    box-shadow: none;
    transform: none;
  }

  .label-desk {
    display: none;
  }

  .label-movil {
    display: block;
  }

  .side-label {
    white-space: nowrap;
    line-height: 1.1;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sidebar {
    overflow: hidden;
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
  }

  .label-long {
    display: none;
  }

  .label-short {
    display: inline;
  }

  .side-badge {
    position: absolute;
    top: 2px;
    right: calc(50% - 22px);
    min-width: 18px;
    padding: 0 5px;
    font-size: 0.62rem;
  }

  .topbar {
    padding: 14px 16px;
    flex-wrap: wrap;
    row-gap: 8px;
  }

  .topbar-title {
    flex: 1 1 auto;
    min-width: 0;
  }

  .topbar-title h1 {
    font-size: 1.15rem;
  }

  .logout-mobile {
    display: inline-flex;
  }

  .clave-movil {
    display: inline-flex;
  }

  .topbar-title p,
  .avisos-label,
  .stock-label,
  .stock-breakdown {
    display: none;
  }

  .alert-banner {
    margin: 14px 16px 0;
  }

  .workspace {
    padding: 18px 16px 96px;
  }
}
</style>
