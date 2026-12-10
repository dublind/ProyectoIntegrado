export type CampoSeleccionable = { focus: () => void; select: () => void };
export type Portapapeles = { writeText: (texto: string) => Promise<void> };

// Copia el texto. Si el portapapeles no está o falla, deja el campo seleccionado para copiarlo a mano.
export async function copiarTexto(
  texto: string,
  campo?: CampoSeleccionable | null,
  portapapeles?: Portapapeles | null,
): Promise<'copiado' | 'seleccionado'> {
  const clipboard =
    portapapeles === undefined
      ? typeof navigator !== 'undefined'
        ? navigator.clipboard
        : null
      : portapapeles;
  try {
    if (!clipboard?.writeText) throw new Error('sin portapapeles');
    await clipboard.writeText(texto);
    return 'copiado';
  } catch {
    campo?.focus();
    campo?.select();
    return 'seleccionado';
  }
}
