# Despliegue y base de datos

Estado al 16/11/2026. Cubre los PBI 103 y 104 y deja el avance de 78, 105, 106 y 107.

## Dónde corre

| Pieza | Servicio | Detalle |
| --- | --- | --- |
| Aplicación (API + frontend compilado) | Railway, proyecto `proyecto-integrado-agua`, servicio `web` | https://web-production-73dbabd8.up.railway.app · región us-east4 · Node 22 · healthcheck `/api/health` |
| Base de datos | Supabase, proyecto `proyecto-integrado-agua` (organización de `dublind`) | PostgreSQL 17 · us-east-1 · plan Free |

Railway se conecta a Supabase por el **session pooler** (`aws-1-us-east-1.pooler.supabase.com:5432`), porque Railway solo tiene IPv4 y la conexión directa de Supabase es IPv6.

## Decisión de base de datos (PBI 104)

Opciones evaluadas:

| Opción | Costo mensual | Persistencia | Observaciones |
| --- | --- | --- | --- |
| PGlite con volumen en Railway | Railway Hobby US$5 + volumen US$0,15/GB | Sí, mientras exista el volumen | Una sola instancia; respaldos manuales; no es el backend oficial |
| Railway Postgres | Incluido en el uso de Railway Hobby (US$5 con US$5 de uso) | Sí | Se probó y se eliminó al pasar a Supabase |
| **Supabase (elegida)** | **US$0 (Free)**; Pro US$25 si se necesita | Sí | Backend oficial según `AGENTS.md`; panel para revisar tablas; respaldos y PITR en planes pagados |

Decisión: **Supabase**. Es el backend oficial del proyecto, no suma costo al plan Free y separa los datos del servidor de aplicación. Costo total actual: Railway Hobby (US$5/mes con US$5 de uso incluido) + Supabase Free (US$0). Confirmar precios vigentes en railway.com/pricing y supabase.com/pricing.

Límites del plan Free de Supabase a vigilar: 500 MB de base, el proyecto se pausa tras 7 días sin actividad y no incluye respaldos descargables (ver PBI 107).

## Cómo funciona el código

- `backend/db.mjs`: con `DATABASE_URL` usa PostgreSQL (`pg`) con la misma interfaz que PGlite; sin ella, PGlite local en `.local/postgres`. El pool usa pocos clientes (`PG_POOL_MAX`, por defecto 3, tope 10), los suelta a los 5 s de ocio, los recicla a los 5 min y reintenta los cortes del pooler. Un cliente roto no vuelve al pool.
- El esquema se aplica **una sola vez**: si existe `schema_local` no se vuelve a sembrar, y un candado de transacción (`pg_advisory_xact_lock`) evita que dos instancias lo creen a la vez. Los cambios posteriores (`database/sprint2-avisos.sql`, `database/sprint3-cuadratura.sql`, `database/sprint4-planificacion.sql`, `database/sprint5-formatos.sql`, `database/sprint6-webpay.sql`) son idempotentes y se aplican en cada inicio.
- Usuarios iniciales: `ignacio` (administrador), `administrativo`, `chofer`. `DEMO_PASSWORD` solo se usa al crear la base (cuando todavía no existe `schema_local`). Un arranque posterior no vuelve a escribir esas claves: cada persona las cambia en la app y el dueño puede restablecer la de ventas. En la nube la contraseña inicial nunca se escribe en disco ni en los logs.
- Seguridad: Data API de Supabase desactivada al crear el proyecto y RLS activo en todas las tablas de `public` (el servidor usa el rol `postgres`, que tiene BYPASSRLS).

## Variables en Railway (servicio `web`)

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | Cadena del pooler de Supabase. Hoy es el session pooler (puerto 5432). El pooler transaccional (puerto 6543) también sirve: ver la nota de abajo |
| `PG_POOL_MAX` | Opcional. Clientes del pool (por defecto 3, máximo 10). No hace falta definirla |
| `DEMO_PASSWORD` | Contraseña con la que se siembran los tres usuarios, solo la primera vez que se crea la base. Cambiarla después no actualiza las claves ya guardadas |
| `TRUST_PROXY=1` | Límite de intentos de login por IP real (`X-Forwarded-For`) |
| `WEBPAY_ENV` | `integration`. Cualquier otro valor, incluido `production`, rechaza el pago. Si no se define, queda en integración |
| `WEBPAY_COMMERCE_CODE` | `597055555532` (código público de Webpay Plus en integración). Si no se define, el servidor usa ese mismo código |
| `WEBPAY_API_KEY` | `579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C` (llave pública de integración, la misma para todos los códigos de prueba). Si no se define, el servidor usa esa llave |
| `PUBLIC_BASE_URL` | Origen público sin barra final, por ejemplo `https://web-production-73dbabd8.up.railway.app`. Es la base del link de pago y de la URL de retorno de Transbank |

Pendiente (PBI 105): `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` y `WHATSAPP_APP_SECRET`, cuando Erick las entregue; dominio propio acordado con Erick. El código de comercio y la llave de **producción** de Transbank no van en esta versión: el servidor no llama al host de producción.

## Webpay Plus (integración)

En Pedidos, «Cobrar» abre «Link de Webpay» y «Registrar transferencia» en todo pedido pendiente de pago, aunque se haya tomado por transferencia. «Link de Webpay» crea o reutiliza el link y, si el medio era transferencia, el pedido pasa a Webpay. El link (`/pago/…`) no caduca: el cliente puede pagarlo horas después por WhatsApp. Al abrirlo, el servidor crea un intento en el ambiente de integración. Ese intento dura 5 minutos; si se acaba, reabrir el mismo link inicia otro. Al volver, el servidor hace el commit y deja el pago `CONFIRMADO` y el pedido `Pagado`, o `RECHAZADO` si Transbank rechaza, el cliente anula o se agota el tiempo. Un commit repetido no libera el pedido dos veces. Un link Webpay no se confirma a mano. La transferencia sí: queda registrada y, si cubre el saldo, el pedido se muestra pagado por transferencia.

Variables a agregar en Railway, servicio `web`, con estos valores (son las credenciales públicas de integración documentadas por Transbank, no las de producción):

```
WEBPAY_ENV=integration
WEBPAY_COMMERCE_CODE=597055555532
WEBPAY_API_KEY=579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C
PUBLIC_BASE_URL=https://web-production-73dbabd8.up.railway.app
```

`PUBLIC_BASE_URL` sin barra al final. Si cambia el dominio, se actualiza esa variable. No hace falta migrar a mano: `database/sprint6-webpay.sql` corre al iniciar.

### Tarjetas de prueba

Fuente: [cómo empezar, tarjetas de prueba](https://www.transbankdevelopers.cl/documentacion/como_empezar#tarjetas-de-prueba). Cualquier fecha de expiración futura. Si aparece RUT y clave, usar RUT `11.111.111-1` y clave `123`.

| Tipo | Número | CVV | Resultado |
| --- | --- | --- | --- |
| VISA | 4051885600446623 | 123 | Aprobada |
| AMEX | 370000000002032 | 1234 | Aprobada |
| MASTERCARD | 5186059559590568 | 123 | Rechazada |
| Redcompra | 4051884239937763 | — | Aprobada |
| Redcompra | 4511346660037060 | — | Aprobada |
| Redcompra | 5186008541233829 | — | Rechazada |
| Prepago VISA | 4051886000056590 | 123 | Aprobada |
| Prepago MASTERCARD | 5186174110629480 | 123 | Rechazada |

Para probar anulación, usar «Anular» en el formulario de Webpay. El formulario de integración se cierra solo a los 10 minutos (timeout): el pedido sigue pendiente.

### Cómo probarlo

1. Entrar como `administrativo` o como dueño, crear un pedido y pulsar «Cobrar» → «Link de Webpay». «Copiar link» o «Enviar por WhatsApp» comparten esa URL.
2. Abrir el link (aunque sea horas después). La página redirige a `https://webpay3gint.transbank.cl`.
3. Pagar con la VISA de prueba. Al volver, el comprobante dice que el pedido será entregado mañana y en Pedidos el estado queda pagado.
4. Repetir con la Mastercard para ver el rechazo, y con «Anular» para ver que el pedido sigue pendiente. El mismo link sirve para reintentar.

### Pooler de Supabase

El session pooler (`aws-1-us-east-1.pooler.supabase.com:5432`) reserva un cliente de Supabase por cada conexión del pool de Node. En el plan Free ese cupo es `pool_size: 15`. Con el valor por defecto de 3 clientes, un redeploy (instancia vieja + nueva) más el panel de Supabase cabe en ese cupo. Los cortes `terminating connection due to administrator command`, `db_connection_closed_in_auth` y `EMAXCONNSESSION` los reintenta el job de avisos; no hace falta cambiar variables para eso.

Si el cupo de 15 se vuelve a llenar, se puede cambiar **solo** el puerto de `DATABASE_URL` de `5432` a `6543` (pooler transaccional). Ese modo devuelve la conexión al terminar cada transacción y no exige más clientes de los que el proceso abre. El candado de arranque ya es de transacción, así que el cambio de puerto no requiere otro ajuste de código. No usar la conexión directa (`db.*.supabase.co`): Railway no tiene IPv6.

## Desplegar

```bash
railway up --service web
```

Railway ejecuta `npm ci`, `npm run build` (instala y compila el frontend) y `npm start`. Pendiente (PBI 106): conectar el servicio al repositorio para desplegar automáticamente desde `main` solo con CI aprobado.

## Configuración del servicio (Infrastructure as Code)

Desde el 02/12/2026 la configuración del servicio `web` vive en `.railway/railway.ts` (reemplaza a `railway.json`, que Railway dejó de leer): builder Railpack, `npm start`, healthcheck `/api/health` con 120 s y una réplica en us-east4. Las variables quedan **fuera** del archivo (`variables: { managed: false }`): los secretos se siguen administrando en Railway. Railway no lee `.railway/` al desplegar; los cambios se aplican aparte:

```bash
npm install                # trae el SDK `railway` (devDependency)
railway config plan        # revisa: debe decir 0 to destroy
railway config apply       # aplica los cambios del archivo al servicio
```

En Windows, el SDK busca el CLI en la variable `_`; si `plan` falla con "requires Railway CLI 5.42.1 or newer" aunque el CLI sea más nuevo, se ejecuta el binario nativo con esa variable apuntándolo (PowerShell):

```powershell
$env:_ = "$env:APPDATA\npm\node_modules\@railway\cli\bin\railway.exe"; & $env:_ config plan
```

La política de reinicio (`ON_FAILURE`, 5 reintentos) no existe en el formato nuevo; se ajusta en la configuración del servicio en el panel de Railway.

## Verificado

- `/api/health` responde `{"mode":"PostgreSQL"}`; login de los tres perfiles, estado y exportaciones responden en producción contra Supabase.
- Un redeploy conserva los datos: viven en Supabase, no en el contenedor.
