import { buscarComuna } from './comunas';

// Validaciones del formulario de pedido (Bug 93: los errores se muestran junto a cada campo)

export interface DatosPedidoForm {
  nombre: string;
  telefono: string;
  direccion: string;
  comuna: string;
  cantidades: number[]; // bidones de cada formato (20 L, 10 L); un formato puede ir en 0
}

// Solo dígitos: un bidón no se fracciona (7,5 o 7.1 no son cantidades reales)
// (al pegar "7,5" queda la parte entera, 7; lo que no empieza con un dígito queda en 0)
export function cantidadEntera(valor: unknown): number {
  const digitos = /^\s*(\d+)/.exec(String(valor ?? ''))?.[1];
  return digitos ? Math.min(Number(digitos), 999) : 0;
}

export type ErroresPedido = Partial<Record<keyof DatosPedidoForm, string>>;

/**
 * Normaliza un móvil chileno a "+56 9 XXXX XXXX".
 * Acepta: +56912345678, 56 9 1234 5678, 912345678, 9 1234-5678.
 */
export function normalizarTelefono(valor: string): string | null {
  const digitos = valor.replace(/\D/g, '');
  let local = digitos;
  if (local.startsWith('56')) local = local.slice(2);
  if (!/^9\d{8}$/.test(local)) return null;
  return `+56 9 ${local.slice(1, 5)} ${local.slice(5)}`;
}

export function validarTelefono(valor: string): string | undefined {
  if (!valor.trim()) return 'Ingresa el teléfono de WhatsApp del cliente.';
  if (!normalizarTelefono(valor)) {
    return 'Teléfono inválido. Usa un móvil chileno de 9 dígitos, por ejemplo +56 9 1234 5678.';
  }
  return undefined;
}

export function validarDireccion(valor: string): string | undefined {
  const v = valor.trim();
  if (!v) return 'Ingresa la dirección de entrega.';
  if (v.length < 5) return 'Dirección demasiado corta. Indica calle y número.';
  if (!/[a-záéíóúñ]{2,}/i.test(v)) return 'Dirección inválida. Debe incluir el nombre de la calle.';
  if (!/\d/.test(v)) return 'Dirección inválida. Falta el número de la calle (ej: Av. Providencia 1245).';
  return undefined;
}

export function validarCampoPedido(campo: keyof DatosPedidoForm, datos: DatosPedidoForm): string | undefined {
  switch (campo) {
    case 'nombre':
      return datos.nombre.trim().length < 3 ? 'Ingresa el nombre del cliente (mínimo 3 caracteres).' : undefined;
    case 'telefono':
      return validarTelefono(datos.telefono);
    case 'direccion':
      return validarDireccion(datos.direccion);
    case 'comuna':
      if (!datos.comuna.trim()) return 'Selecciona la comuna de entrega.';
      return buscarComuna(datos.comuna) ? undefined : 'Comuna fuera de la zona de cobertura.';
    case 'cantidades': {
      const cantidades = datos.cantidades.map(Number);
      if (cantidades.some(n => !Number.isInteger(n) || n < 0)) return 'Usa números enteros, sin decimales.';
      if (cantidades.reduce((a, n) => a + n, 0) < 1) return 'Indica al menos 1 bidón de 20 L o de 10 L.';
      if (cantidades.some(n => n > 50)) return 'Máximo 50 bidones por formato.';
      return undefined;
    }
  }
}

export function validarPedido(datos: DatosPedidoForm): ErroresPedido {
  const errores: ErroresPedido = {};
  (['nombre', 'telefono', 'direccion', 'comuna', 'cantidades'] as const).forEach(campo => {
    const msg = validarCampoPedido(campo, datos);
    if (msg) errores[campo] = msg;
  });
  return errores;
}
