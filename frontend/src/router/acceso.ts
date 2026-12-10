import type { RouteLocationNormalized, RouteLocationResolved } from 'vue-router';
import type { User } from '../services/api';

// Perfiles con acceso a cada ruta (meta.roles). Sin meta.roles: cualquier sesión iniciada.
// Si una ruta hija declara perfiles, esos mandan: el panel deja entrar a ventas, y Equipo solo al dueño.
export function puedeEntrar(to: RouteLocationNormalized | RouteLocationResolved, user: User) {
  const conRoles = to.matched.filter(r => ((r.meta.roles as User['rol'][] | undefined) ?? []).length > 0);
  const roles = (conRoles.at(-1)?.meta.roles as User['rol'][] | undefined) ?? [];
  return roles.length === 0 || roles.includes(user.rol);
}
