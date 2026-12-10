import { describe, expect, it, vi } from 'vitest';
import { copiarTexto } from './portapapeles';

const campo = () => ({ focus: vi.fn(), select: vi.fn() });

describe('Copiar el link de pago', () => {
  it('confirma la copia cuando el portapapeles acepta el texto', async () => {
    const input = campo();
    const writeText = vi.fn(async () => undefined);
    await expect(copiarTexto('https://agua.example/pago/abc', input, { writeText })).resolves.toBe(
      'copiado',
    );
    expect(writeText).toHaveBeenCalledWith('https://agua.example/pago/abc');
    expect(input.focus).not.toHaveBeenCalled();
    expect(input.select).not.toHaveBeenCalled();
  });

  it('selecciona el campo si el portapapeles rechaza la copia', async () => {
    const input = campo();
    const writeText = vi.fn(async () => {
      throw new Error('denied');
    });
    await expect(copiarTexto('https://agua.example/pago/abc', input, { writeText })).resolves.toBe(
      'seleccionado',
    );
    expect(input.focus).toHaveBeenCalledTimes(1);
    expect(input.select).toHaveBeenCalledTimes(1);
  });

  it('selecciona el campo si no hay API de portapapeles', async () => {
    const input = campo();
    await expect(copiarTexto('https://agua.example/pago/abc', input, null)).resolves.toBe(
      'seleccionado',
    );
    expect(input.select).toHaveBeenCalledTimes(1);
  });
});