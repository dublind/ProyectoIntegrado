# Arquitectura y contratos — PBI 53

```mermaid
flowchart LR
  Admin[Vue: administración] --> API[Contrato REST de negocio]
  Chofer[Vue: reparto + cola IndexedDB] --> API
  API --> SQL[Modelo PostgreSQL de Agustín + extensión]
  WhatsApp[WhatsApp: coordinación humana hoy] -. integración pendiente .-> API
  Webpay[Transbank integración] -. commit idempotente .-> API
  SQL -. destino oficial .-> Supabase[Supabase PostgreSQL / Auth / RLS]
```

En desarrollo el contrato se ejecuta en Node/HTTP y el SQL en PGlite, sobre archivos en `.local/postgres`. La interfaz no usa el store de demostración original para autorizar ni cambiar inventario. La instancia se vincula exclusivamente a `127.0.0.1` y solo guarda datos de ejemplo.

## Contratos REST

Las rutas de negocio requieren sesión, salvo el link de pago (`/pago/:token`) y el retorno de Transbank, que los abre el cliente. Los errores de la API devuelven `{error}` y estado HTTP 400 (datos), 401 (sesión), 403 (perfil), 404 (registro) o 409 (conflicto/regla). Una transacción falla completa, sin guardar movimientos parciales.

| Ruta | Método | Perfil / operación |
| --- | --- | --- |
| `/api/auth/login`, `/auth/me`, `/auth/logout` | POST, GET, POST | Acceso local, consulta y revocación |
| `/api/auth/password` | POST | Cualquier sesión: `{ actual, nueva }` (mínimo 10). Cierra las otras sesiones de esa cuenta. No devuelve ni registra la clave |
| `/api/usuarios`, `/api/usuarios/:username/clave` | GET, POST | Solo administrador: lista de ventas y restablecer su clave (`{ nueva }`), sin la clave anterior |
| `/api/clients`, `/clients/:id` | GET/POST, GET/PATCH | Administrador/administrativo; duplicados por teléfono/RUT; ficha y último pedido |
| `/api/addresses`, `/addresses/:id` | POST/PATCH | Alta/actualización; no trasladar dirección a otro cliente |
| `/api/orders`, `/orders/:id` | POST/GET | Crear pedido/detalle e historial |
| `/api/orders/:id/authorize` | POST | Solo administrativo; `CON_RETORNO` o `SIN_RETORNO` y motivo |
| `/api/payments`, `/payments/:id/validate` | POST | Solo transferencia: referencia, monto, confirmar/rechazar con autor/fecha. `WEBPAY` se rechaza. La cuenta es la activa (o la de menor id) y no rota a los 45 comprobantes |
| `/api/payments/:id/webpay` | POST | Link de pago Webpay Plus (integración) para cualquier pedido con saldo. Si el medio era transferencia, pasa a Webpay. Lo abre el cliente sin sesión en `/pago/:token` |
| `/api/payments/webpay/retorno` | GET/POST | Retorno de Transbank: commit idempotente, anulación o timeout |
| `/api/vehicles`, `/vehicles/:id` | POST/PATCH/DELETE | Capacidades, edición y desactivación preservando historial |
| `/api/turns`, `/turns/:id/vehicle`, `/start`, `/close` | POST | Planificación, carga atómica y descarga/continuidad |
| `/api/stops/:id/deliver` | POST | Chofer de la ruta: cantidades, aceptación parcial, ausencia y evento único |
| `/api/returns/:id/collect`, `/writeoff` | POST | Chofer de la ruta / administrador después de 60 días |
| `/api/inventory/:id/classify` | POST | Clasificación administrativa de reporte roto |
| `/api/inventory/0/writeoff`, `/fill`, `/initial` | POST | Solo administrador, motivos y confirmación física para baja |
| `/api/state` | GET | Snapshot restringido por perfil; mensaje interno únicamente administrativo |

## Permisos

| Operación | Administrador | Administrativo | Chofer |
| --- | --- | --- | --- |
| Clientes/direcciones/pedidos/pagos | Sí | Sí | No |
| Nota de no retornados y autorización de nuevo pedido | No | Sí | No |
| Clasificar roto informado | Sí | Sí | No |
| Baja definitiva e ingreso/embotellación | Sí | No | No |
| Planificar ruta/vehículo/carga | Sí | Sí | No |
| Entregar/retirar/reportar | No | No | Solo su turno |

## Fallos de integración

- **Webpay:** el panel entrega un link de Webpay Plus contra el ambiente de integración de Transbank (`WEBPAY_ENV=integration`) para cualquier pedido impago, también si se tomó por transferencia; en ese caso `medio_preferido` pasa a `WEBPAY`. El commit lo hace el servidor al retorno, una sola vez; anulación, timeout o rechazo dejan el pedido pendiente y no lo encolan dos veces. No hay credenciales ni host de producción en esta versión. El registro manual (`POST /payments` + validar) es solo para transferencias. Un cuerpo con medio `WEBPAY`, o validar un pago que ya es Webpay, responde 409: Transbank es el único que confirma ese medio.
- **Cuenta de transferencia:** una sola cuenta, la activa o la de menor id si ninguna lo está. El contador de comprobantes sube y no cambia de cuenta a los 45.
- **WhatsApp:** la coordinación es humana; la app conserva motivo/autorización. El adaptador futuro necesita número, permisos y plantillas; un fallo de envío no supone aceptación del cliente ni modificación de stock.
- **Geografía:** se ordenan coordenadas reales guardadas en las direcciones (latitud/longitud), con ubicaciones faltantes al final. Esto es orden geográfico básico; no se declara optimización vial. El enlace Maps permite revisar la dirección.
- **Sin conexión:** el chofer mantiene su última ruta local y almacena entregas/retiros en IndexedDB con evento único. Al volver la red se reintentan. Un 401, un 403 de sesión, un corte, un 429 o un 5xx dejan la acción en la cola. Un 409 o un 422 (u otro rechazo de negocio) sale de la cola y queda en la lista de rechazadas, visible. No se cachean sesiones ni pagos en el service worker. Un registro en cola no se muestra como confirmado por el servidor.
- **Datos:** consultas parametrizadas; transacciones para inventario/pago/entrega; libro inmutable y saldos no negativos. No se ejecutan DROP en cada arranque.

## Integración oficial con Supabase

El proyecto Supabase del equipo no está accesible en el conector de esta sesión. Se debe importar la **estructura** del modelo y la extensión en una base de desarrollo nueva, sin ejecutar el script de demostración destructivo sobre datos reales. Sustituir el acceso local por Supabase Auth y asignar perfiles mediante datos controlados por servidor (app_metadata o tabla protegida), habilitar RLS en cada tabla expuesta y proteger columnas/notas internas. No usar user_metadata ni service_role en el frontend. Las vistas también deben respetar RLS. Esta integración exige pruebas independientes antes de considerarse terminada.

Referencia consultada: [desarrollo local de Supabase](https://supabase.com/docs/guides/local-development), [autenticación por contraseña](https://supabase.com/docs/guides/auth/passwords). El changelog se revisó; la desactivación futura de cifrados TLS antiguos no afecta al adaptador de loopback ni a clientes actuales de navegador.
