// Teléfono para wa.me: solo dígitos. Si no trae código de país, se antepone 56 (Chile).
export function telefonoWhatsapp(telefono: string): string {
  const digitos = String(telefono ?? '').replace(/\D/g, '');
  if (!digitos) return '';
  if (digitos.startsWith('56')) return digitos;
  return `56${digitos.replace(/^0+/, '')}`;
}

export function mensajeLinkWebpay(datos: {
  nombre: string;
  codigo: string;
  monto: string;
  enlace: string;
}): string {
  return `Hola ${datos.nombre.trim()}, aquí puedes pagar tu pedido ${datos.codigo} de AguaMantra por ${datos.monto} con Webpay: ${datos.enlace}`;
}

// Sin teléfono, WhatsApp abre el selector de chat con el mensaje ya escrito.
export function urlWhatsapp(telefono: string, mensaje: string): string {
  const texto = encodeURIComponent(mensaje);
  const numero = telefonoWhatsapp(telefono);
  return numero ? `https://wa.me/${numero}?text=${texto}` : `https://wa.me/?text=${texto}`;
}
