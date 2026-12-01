// Datos de demostración: clientes con nombres variados, furgones con otros nombres y
// pedidos que entraron durante los últimos 7 días, planificados a lo largo de la semana.
//
// Uso (local, con `npm run dev` detenido porque PGlite admite un solo proceso):
//   node scripts/demo-semana.mjs
// Producción (Railway inyecta DATABASE_URL):
//   railway run --service web node scripts/demo-semana.mjs
//
// Todo pasa por las mismas reglas del backend (execute): pagos, cupos, un domicilio por día.
// Solo pedidos pagados en la cola "por planificar" (para arrastrarlos a mano al calendario):
//   node scripts/demo-semana.mjs --clientes=10 --por-planificar
// Es idempotente: un cliente de demostración que ya existe (mismo teléfono) no se vuelve a crear.
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../backend/db.mjs';
import { execute } from '../backend/service.mjs';

const NOMBRES = [
  'Camila', 'Matías', 'Valentina', 'Benjamín', 'Javiera', 'Sebastián', 'Fernanda', 'Tomás',
  'Catalina', 'Joaquín', 'Antonia', 'Diego', 'Isidora', 'Vicente', 'Martina', 'Agustín',
  'Florencia', 'Lucas', 'Emilia', 'Maximiliano', 'Josefa', 'Cristóbal', 'Amanda', 'Felipe',
  'Trinidad', 'Gaspar', 'Renata', 'Ignacio', 'Constanza', 'Rodrigo',
];
const APELLIDOS = [
  'Rojas', 'González', 'Muñoz', 'Díaz', 'Soto', 'Contreras', 'Silva', 'Martínez', 'Sepúlveda',
  'Morales', 'Fuentes', 'Araya', 'Espinoza', 'Torres', 'Castillo', 'Reyes', 'Herrera', 'Navarro',
  'Valenzuela', 'Pérez', 'Carrasco', 'Vargas', 'Gutiérrez', 'Ramírez', 'Álvarez', 'Figueroa', 'Pizarro',
];
const CALLES = {
  Providencia: ['Av. Pedro de Valdivia', 'Los Leones', 'Manuel Montt', 'Eliodoro Yáñez'],
  'Ñuñoa': ['Irarrázaval', 'Pedro de Valdivia', 'José Pedro Alessandri', 'Grecia'],
  'Las Condes': ['Apoquindo', 'Cristóbal Colón', 'Tomás Moro', 'Manquehue Sur'],
  Santiago: ['San Diego', 'Lord Cochrane', 'Santa Isabel', 'Portugal'],
  'La Reina': ['Larraín', 'Echeñique', 'Príncipe de Gales', 'Ossa'],
  Macul: ['Av. Macul', 'Quilín', 'Exequiel Fernández', 'Los Plátanos'],
  'San Miguel': ['Gran Avenida', 'Departamental', 'El Llano Subercaseaux', 'Carlos Edwards'],
  Vitacura: ['Vitacura', 'Kennedy', 'Padre Hurtado', 'Alonso de Córdova'],
  'Peñalolén': ['Grecia', 'Tobalaba', 'Consistorial', 'Las Parcelas'],
};
const COMUNAS = Object.keys(CALLES);
// 63 clientes distintos: [nombre, comuna, calle, número]
const CLIENTES = Array.from({ length: 63 }, (_, i) => {
  const comuna = COMUNAS[i % COMUNAS.length];
  return [
    `${NOMBRES[i % NOMBRES.length]} ${APELLIDOS[(i * 7) % APELLIDOS.length]}`,
    comuna,
    CALLES[comuna][Math.floor(i / COMUNAS.length) % 4],
    String(100 + ((i * 383) % 9800)),
  ];
});

const CENTRO = {
  Providencia: [-33.4314, -70.6093],
  'Ñuñoa': [-33.4569, -70.5979],
  'Las Condes': [-33.4089, -70.567],
  Santiago: [-33.4489, -70.6693],
  'La Reina': [-33.445, -70.5355],
  Macul: [-33.487, -70.599],
  'San Miguel': [-33.497, -70.651],
  Vitacura: [-33.39, -70.572],
  'Peñalolén': [-33.485, -70.54],
};

const FURGONES = [
  { patente: 'KXBT-41', modelo: 'Hyundai Porter', capacidad: 24 },
  { patente: 'LRPD-73', modelo: 'Peugeot Boxer', capacidad: 30 },
];

const args = process.argv.slice(2);
const opcion = (nombre) => args.find((a) => a.startsWith(`--${nombre}=`))?.split('=')[1];
const SOLO_COLA = args.includes('--por-planificar');
const CANTIDAD = Math.min(CLIENTES.length, Number(opcion('clientes') ?? CLIENTES.length));

const telefono = (i) => '569900' + String(1000 + i).padStart(5, '0');
const jitter = (seed) => (((seed * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.012;

const db = await openDatabase();
try {
  await seed();
} finally {
  await db.close();
}

async function seed() {
  const admin = (
    await db.query(
      "SELECT username,nombre,rol FROM usuario_local WHERE rol='administrador' AND activo ORDER BY id LIMIT 1",
    )
  ).rows[0];
  if (!admin) throw new Error('No hay un administrador activo');
  const run = (method, url, body = {}) =>
    db.transaction((tx) => execute(tx, admin, method, url, body));

  // Furgones con otros nombres (mismo chofer activo si no hay más choferes)
  const choferes = (
    await db.query("SELECT username FROM usuario_local WHERE rol='chofer' AND activo ORDER BY id")
  ).rows.map((r) => r.username);
  for (const [i, f] of (SOLO_COLA ? [] : FURGONES).entries()) {
    const existe = (await db.query('SELECT 1 FROM vehiculo WHERE patente=$1', [f.patente])).rows.length;
    if (!existe) await run('POST', '/api/vehicles', { ...f, chofer: choferes[i % choferes.length] });
  }
  const vehiculos = (
    await db.query('SELECT id, modelo, capacidad FROM vehiculo WHERE activo ORDER BY id')
  ).rows;
  const dias = (
    await db.query(
      "SELECT to_char(CURRENT_DATE + g, 'YYYY-MM-DD') AS fecha FROM generate_series(0,6) g ORDER BY g",
    )
  ).rows.map((r) => r.fecha);

  const creados = [];
  let planificados = 0;
  for (const [i, [nombre, comuna, calle, numero]] of CLIENTES.slice(0, CANTIDAD).entries()) {
    if ((await db.query('SELECT 1 FROM cliente WHERE telefono=$1', [telefono(i)])).rows.length) continue;
    const c = await run('POST', '/api/clients', { nombre, telefono: telefono(i) });
    const [lat, lng] = CENTRO[comuna];
    const d = await run('POST', '/api/addresses', {
      id_cliente: c.id_cliente,
      calle,
      numero,
      comuna,
      latitud: lat + jitter(i + 1),
      longitud: lng + jitter(i + 7),
    });
    const cantidad = 1 + ((i * 7) % 5);
    const p = await run('POST', '/api/orders', {
      id_cliente: c.id_cliente,
      id_direccion: d.id_direccion,
      cantidad,
    });
    // Los últimos 3 esperan pago; los 3 anteriores quedan pagados por planificar
    const espera = !SOLO_COLA && i >= CANTIDAD - 3;
    const porPlanificar = SOLO_COLA || (!espera && i >= CANTIDAD - 6);
    // Entraron en los últimos 7 días; los que esperan, hoy (en modo cola, todos hoy)
    const diasAtras = espera || SOLO_COLA ? 0 : porPlanificar ? i % 2 : 6 - (i % 7);
    creados.push({ id: p.id_pedido, diasAtras, hora: 8 + ((i * 5) % 12), minuto: (i * 17) % 60 });
    if (espera) continue;

    const monto = cantidad * Number(p.precio_unitario) + Number(p.recargo ?? 0);
    const pago = await run('POST', '/api/payments', {
      id_pedido: p.id_pedido,
      medio: i % 3 === 0 ? 'WEBPAY' : 'TRANSFERENCIA',
      monto,
      comprobante: 'DEMO-' + randomUUID().slice(0, 8),
      evento: randomUUID(),
    });
    if (pago?.id_pago && pago.estado !== 'CONFIRMADO') {
      await run('POST', `/api/payments/${pago.id_pago}/validate`, { estado: 'CONFIRMADO' });
    }
    if (porPlanificar) {
      // Al confirmarse el pago el backend lo suma solo a una ruta en bodega: se devuelve a la cola
      const enRuta = (
        await db.query("SELECT 1 FROM parada WHERE pedido_id=$1 AND estado='planificada'", [p.id_pedido])
      ).rows.length;
      if (enRuta) await run('POST', `/api/orders/${p.id_pedido}/unplan`);
      continue;
    }

    // Reparte por día y furgón; si un día o furgón no admite (cupo, ruta cerrada), prueba el siguiente
    let listo = false;
    for (let k = 0; k < dias.length * vehiculos.length && !listo; k++) {
      const dia = dias[(i + Math.floor(k / vehiculos.length)) % dias.length];
      const v = vehiculos[(i + k) % vehiculos.length];
      try {
        await run('POST', `/api/orders/${p.id_pedido}/plan`, { vehiculo_id: v.id, fecha: dia });
        listo = true;
        planificados++;
      } catch (err) {
        if (err.status !== 409) throw err;
      }
    }
  }

  // Hora de ingreso repartida en la semana (solo los pedidos de demostración), en hora de Chile
  // y nunca en el futuro. La columna es TIMESTAMP sin zona: se guarda en la zona de la sesión,
  // igual que su DEFAULT CURRENT_TIMESTAMP.
  for (const [n, o] of creados.entries()) {
    await db.query(
      `UPDATE pedido SET fecha_creacion = LEAST(
          (date_trunc('day', now() AT TIME ZONE 'America/Santiago') - make_interval(days => $2)
            + make_interval(hours => $3, mins => $4)) AT TIME ZONE 'America/Santiago',
          now() - make_interval(mins => $5)
        ) AT TIME ZONE current_setting('TimeZone')
       WHERE id_pedido = $1`,
      [o.id, o.diasAtras, o.hora, o.minuto, 5 + ((n * 13) % 90)],
    );
  }
  console.log(
    `Listo: ${creados.length} pedidos de demostración nuevos, ${planificados} planificados en ${vehiculos.length} furgones.`,
  );
}
