import { describe, expect, it } from 'vitest';
import { ApiError } from '../services/api';
import { conservarEnCola, esErrorDeSesion } from './colaChofer';

describe('Cola del chofer: qué error se reintenta', () => {
  it('conserva sesión, red, 429 y 5xx', () => {
    expect(conservarEnCola(new TypeError('Failed to fetch'))).toBe(true);
    expect(conservarEnCola(new ApiError('Inicia sesión para continuar', 401, {}))).toBe(true);
    expect(conservarEnCola(new ApiError('Inicia sesión para continuar', 403, {}))).toBe(true);
    expect(conservarEnCola(new ApiError('Demasiadas solicitudes', 429, {}))).toBe(true);
    expect(conservarEnCola(new ApiError('No se pudo completar la operación', 500, {}))).toBe(true);
    expect(conservarEnCola(new ApiError('No disponible', 503, {}))).toBe(true);
    expect(conservarEnCola(new ApiError('Origen no autorizado', 403, {}))).toBe(true);
  });

  it('descarta el rechazo de negocio', () => {
    expect(conservarEnCola(new ApiError('Parada ya resuelta o turno no iniciado', 409, {}))).toBe(false);
    expect(conservarEnCola(new ApiError('Cantidades superiores a la carga', 422, {}))).toBe(false);
    expect(conservarEnCola(new ApiError('Monto inválido', 400, {}))).toBe(false);
    expect(conservarEnCola(new ApiError('Ruta no encontrada', 404, {}))).toBe(false);
    expect(conservarEnCola(new ApiError('Parada asignada a otro chofer', 403, {}))).toBe(false);
    expect(conservarEnCola(new ApiError('Acción no permitida para tu perfil', 403, {}))).toBe(false);
  });

  it('reconoce el 403 de sesión y no el de permiso', () => {
    expect(esErrorDeSesion(401, 'Inicia sesión para continuar')).toBe(true);
    expect(esErrorDeSesion(403, 'La sesión no es válida')).toBe(true);
    expect(esErrorDeSesion(403, 'Parada asignada a otro chofer')).toBe(false);
  });
});
