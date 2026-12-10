import { describe, expect, it } from 'vitest';
import type { RouteLocationResolved } from 'vue-router';
import type { User } from '../services/api';
import { puedeEntrar } from './acceso';

function ruta(niveles: Array<User['rol'][] | undefined>): RouteLocationResolved {
  return {
    matched: niveles.map((roles) => ({ meta: roles ? { roles } : {} })),
  } as RouteLocationResolved;
}

const usuario = (rol: User['rol']): User => ({ username: 'u', nombre: 'Persona', rol });

describe('puedeEntrar', () => {
  it('en Equipo manda el perfil de la ruta hija: solo el dueño', () => {
    const equipo = ruta([['administrador', 'administrativo'], ['administrador']]);
    expect(puedeEntrar(equipo, usuario('administrador'))).toBe(true);
    expect(puedeEntrar(equipo, usuario('administrativo'))).toBe(false);
    expect(puedeEntrar(equipo, usuario('chofer'))).toBe(false);
  });

  it('la vista técnica /sistema es solo del dueño', () => {
    const sistema = ruta([['administrador']]);
    expect(puedeEntrar(sistema, usuario('administrador'))).toBe(true);
    expect(puedeEntrar(sistema, usuario('administrativo'))).toBe(false);
    expect(puedeEntrar(sistema, usuario('chofer'))).toBe(false);
  });

  it('el panel sigue abierto para ventas y cerrado para el chofer', () => {
    const panel = ruta([['administrador', 'administrativo']]);
    expect(puedeEntrar(panel, usuario('administrativo'))).toBe(true);
    expect(puedeEntrar(panel, usuario('administrador'))).toBe(true);
    expect(puedeEntrar(panel, usuario('chofer'))).toBe(false);
  });
});
