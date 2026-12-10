import { describe, expect, it } from 'vitest';
import { mensajeLinkWebpay, telefonoWhatsapp, urlWhatsapp } from './whatsapp';

describe('WhatsApp del link de pago', () => {
  it('deja solo dígitos y no repite el 56 de un móvil ya normalizado', () => {
    expect(telefonoWhatsapp('+56 9 9000 1002')).toBe('56990001002');
    expect(telefonoWhatsapp('56 9 9000 1002')).toBe('56990001002');
  });

  it('antepone 56 si el número no trae código de país', () => {
    expect(telefonoWhatsapp('9 9000 1002')).toBe('56990001002');
    expect(telefonoWhatsapp('09 9000 1002')).toBe('56990001002');
  });

  it('sin teléfono abre el selector de chat con el mensaje', () => {
    const mensaje = mensajeLinkWebpay({
      nombre: 'Ana Pérez',
      codigo: 'PED-7',
      monto: '$3.500',
      enlace: 'https://agua.example/pago/abc',
    });
    expect(mensaje).toBe(
      'Hola Ana Pérez, aquí puedes pagar tu pedido PED-7 de AguaMantra por $3.500 con Webpay: https://agua.example/pago/abc',
    );
    const sinTelefono = urlWhatsapp('', mensaje);
    expect(sinTelefono.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(sinTelefono.slice('https://wa.me/?text='.length))).toBe(mensaje);
    expect(urlWhatsapp('+56 9 9000 1002', mensaje)).toBe(
      `https://wa.me/56990001002?text=${encodeURIComponent(mensaje)}`,
    );
  });
});
