import { ApiError } from '../services/api';

export interface AccionRechazada {
  id: string;
  username: string;
  path: string;
  mensaje: string;
  cuando: string;
}

export interface AvisoSesionCola {
  username: string;
  cantidad: number;
}

const CLAVE_RECHAZADAS = 'pi_cola_rechazadas';
const CLAVE_SESION = 'pi_cola_sesion_vencida';

function almacenamiento() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function leerJson<T>(clave: string): T | null {
  try {
    const raw = almacenamiento()?.getItem(clave);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function escribirJson(clave: string, valor: unknown) {
  try {
    almacenamiento()?.setItem(clave, JSON.stringify(valor));
  } catch {
    /* el teléfono no dejó guardar: la lista sigue en memoria mientras la app esté abierta */
  }
}

// 401 y 403 de sesión, cortes de red, 5xx y 429 se reintentan.
// 403 de permiso u origen de negocio, y 400/404/409/422, no van a funcionar con el mismo cuerpo.
export function esErrorDeSesion(status: number, mensaje: string) {
  if (status === 401) return true;
  return status === 403 && /sesi[oó]n|inicia sesi/i.test(mensaje);
}

export function conservarEnCola(err: unknown) {
  if (!(err instanceof ApiError)) return true;
  if (esErrorDeSesion(err.status, err.message)) return true;
  if (err.status === 408 || err.status === 425 || err.status === 429) return true;
  if (err.status >= 500) return true;
  if (err.status === 403 && /origen no autorizado|otro sitio/i.test(err.message)) return true;
  return false;
}

export function leerRechazadas(username: string): AccionRechazada[] {
  const todas = leerJson<AccionRechazada[]>(CLAVE_RECHAZADAS) ?? [];
  return todas.filter((item) => item.username === username);
}

export function guardarRechazada(item: AccionRechazada) {
  const todas = (leerJson<AccionRechazada[]>(CLAVE_RECHAZADAS) ?? []).filter((r) => r.id !== item.id);
  todas.push(item);
  escribirJson(CLAVE_RECHAZADAS, todas);
}

export function quitarRechazada(id: string) {
  const todas = (leerJson<AccionRechazada[]>(CLAVE_RECHAZADAS) ?? []).filter((r) => r.id !== id);
  escribirJson(CLAVE_RECHAZADAS, todas);
}

export function marcarSesionVencida(username: string, cantidad: number) {
  escribirJson(CLAVE_SESION, { username, cantidad } satisfies AvisoSesionCola);
}

export function leerSesionVencida(): AvisoSesionCola | null {
  const data = leerJson<AvisoSesionCola>(CLAVE_SESION);
  if (!data || typeof data.username !== 'string' || typeof data.cantidad !== 'number') return null;
  return data;
}

export function limpiarSesionVencida() {
  try {
    almacenamiento()?.removeItem(CLAVE_SESION);
  } catch {
    /* sin almacenamiento */
  }
}
