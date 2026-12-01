import { describe, expect, it } from 'vitest';
import { cantidadEntera, validarCampoPedido, type DatosPedidoForm } from './validacion';

const datos = (cantidades: number[]): DatosPedidoForm => ({
  nombre: 'Juan Soto', telefono: '+56 9 2222 2222', direccion: 'Siempre Viva 234', comuna: 'Las Condes', cantidades
});

describe('Cantidad de bidones: solo números enteros', () => {
  it('se queda con la parte entera: un bidón no se fracciona', () => {
    expect(cantidadEntera('7')).toBe(7);
    expect(cantidadEntera('7,5')).toBe(7);
    expect(cantidadEntera('7.1')).toBe(7);
    expect(cantidadEntera('1e2')).toBe(1);
    expect(cantidadEntera('-3')).toBe(0);
    expect(cantidadEntera('')).toBe(0);
  });

  it('rechaza decimales, exige al menos un bidón entre 20 L y 10 L y limita cada formato a 50', () => {
    expect(validarCampoPedido('cantidades', datos([7.5, 0]))).toMatch(/enteros/);
    expect(validarCampoPedido('cantidades', datos([0, 0]))).toMatch(/al menos 1/);
    expect(validarCampoPedido('cantidades', datos([0, 51]))).toMatch(/Máximo 50/);
    expect(validarCampoPedido('cantidades', datos([7, 0]))).toBeUndefined();
    expect(validarCampoPedido('cantidades', datos([0, 4]))).toBeUndefined();
    expect(validarCampoPedido('cantidades', datos([3, 4]))).toBeUndefined();
  });
});
