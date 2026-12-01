# Levantamiento: bidón de 10 litros

**Tipo de cambio:** mantención perfectiva (mejora solicitada por el cliente). Se gestiona como solicitud de cambio según el plan de mantención de la EVA 4.
**Estado:** fase 1 implementada (ver sección 8); precio y equivalencia del 10 L pendientes de validar con el cliente.
**Fecha:** 30/11/2026

## 1. Necesidad

Hoy el sistema vende un solo formato: bidón retornable de 20 L a $3.500. El cliente necesita ofrecer el bidón de 10 L como segunda opción al crear pedidos, despacharlo y controlar su stock.

## 2. Situación actual (lo que asume "solo 20 L")

| Capa | Dónde | Supuesto actual |
| :--- | :--- | :--- |
| Base de datos | `database/source/agustin-original.sql` (tabla `producto`) | Una sola fila `BIDON`; el propio modelo deja anotado *"PENDIENTE DE VALIDACIÓN: ¿hay más de un tamaño?"*. |
| Base de datos | `database/extension-sprint1.sql:4-5` | `pedido.tipo_producto` es texto libre (por defecto "20L") y `precio_unitario` tiene valor por defecto 3500. No hay vínculo a `producto`. |
| Backend | `backend/services/orders.mjs:169-175` | El precio no se calcula: queda el 3500 por defecto de la tabla. `tipo_producto` se acepta tal como lo envía el navegador. |
| Backend | `backend/services/inventory.mjs:50-51` | Todos los movimientos se registran con el producto `BIDON` fijo. |
| Frontend | `frontend/src/components/NuevoPedidoModal.vue:98,117,165,170` | Etiqueta "Cantidad de bidones (20L)", precio $3.500 fijo en el resumen y en el subtotal. |
| Frontend | `frontend/src/views/admin/PedidosView.vue:55,176` | Muestra "x 20L" y "botellones (20L)" sin leer el producto. |
| Frontend | `frontend/src/store/mapeo.ts:197,376,389` | Si falta el dato, rellena con "Agua Purificada 20L" / "Bidón 20L". |
| Frontend | `ChoferView.vue:128`, `AguaNivel.vue:41` | Texto y gráfico pensados para 20 L. |
| Planificación | `DespachoView.vue`, `docs/planificacion-api.md` | La capacidad del furgón (N_max) se cuenta en bidones, sin distinguir tamaño. |

Ventaja: el libro de inventario (`movimiento_inventario`) y la vista de saldos ya agrupan por `id_producto`, así que el stock por formato no requiere rediseñar el modelo.

## 3. Preguntas para el cliente (bloquean el diseño)

1. **Precio** del bidón de 10 L. ¿El recargo de delivery por comuna es el mismo?
2. **¿Es retornable?** Si lo es, aplica el mismo ciclo (pendiente de devolución, 30/60 días, rotos). Si es desechable, no genera retiros ni pendientes.
3. **¿Se mezclan formatos en un mismo pedido?** (ej.: 2 de 20 L + 3 de 10 L).
4. **Capacidad del furgón:** ¿cuántos de 10 L caben en el espacio de uno de 20 L? (¿2 por cupo?).
5. **Stock y embotellación:** ¿se embotellan y almacenan por separado? ¿Un vacío de 10 L puede volver como 20 L? (se asume que no).
6. **Cantidad máxima por pedido** para 10 L (hoy 50 para 20 L).
7. ¿Los indicadores y la exportación deben separar ventas por formato?
8. ¿El mensaje de WhatsApp debe nombrar el formato?

## 4. Propuesta de solución

Supuestos hasta tener respuestas: retornable, precio configurable, un 10 L ocupa medio cupo.

### Modelo de datos
- Ampliar `producto` con `precio`, `litros` y `cupos_furgon` (20 L = 1; 10 L = 0,5). Insertar `BIDON_10`; mantener `BIDON` como 20 L para no romper historial.
- Agregar `pedido.id_producto` (FK). Conservar `tipo_producto` y `precio_unitario` como copia histórica al momento de la venta.

### Backend
- `orders.mjs`: recibir `id_producto`, validar que exista y esté activo, y **fijar el precio desde el catálogo en el servidor** (igual que hoy se hace con el recargo).
- `inventory.mjs`: registrar cada movimiento con el producto del pedido, no con `BIDON` fijo.
- Planificación: sumar carga como `cantidad × cupos_furgon` al validar N_max.
- Nuevo `GET /api/products` para que el frontend no tenga precios escritos en el código.
- Retornos y rotos: llevar el producto para que un retiro de 10 L no descuadre el stock de 20 L.

### Frontend
- `NuevoPedidoModal.vue`: selector de formato (20 L / 10 L) con precio desde la API; subtotal calculado con ese precio; el prellenado repite el formato del último pedido.
- `PedidosView.vue`, `ChoferView.vue`, `mapeo.ts`: mostrar el formato real del pedido; quitar los textos "20L" fijos.
- `InventarioView.vue`: stock (llenos, vacíos, rotos) separado por formato.
- `DespachoView.vue`: carga del furgón expresada en cupos, con detalle por formato.

### Alcance recomendado
- **Fase 1 (MVP):** un formato por pedido. Si el cliente quiere ambos, se crean dos pedidos.
- **Fase 2 (si el cliente pide mezclar):** tabla `pedido_detalle` con varias líneas por pedido. Es un cambio mayor que afecta pagos, paradas y retornos.

## 5. Criterios de aceptación (base para las pruebas)

1. Al crear un pedido puedo elegir bidón de 20 L o de 10 L; el resumen muestra el precio unitario y el total del formato elegido.
2. El servidor guarda el precio del catálogo aunque el navegador envíe otro.
3. El listado de pedidos, el detalle y la app del chofer muestran el formato correcto.
4. Al cargar el furgón, el stock de llenos baja solo en el formato despachado.
5. Un furgón de capacidad 20 acepta 40 bidones de 10 L y rechaza el 41 (según la equivalencia que confirme el cliente).
6. Un retiro de vacíos de 10 L suma al stock de vacíos de 10 L, no al de 20 L.
7. Los pedidos antiguos siguen apareciendo como 20 L con su precio original.
8. El prellenado de un cliente repite el formato de su último pedido.

## 6. Impacto y riesgos

- **Datos históricos:** migrar pedidos existentes a `BIDON` (20 L) antes de exigir `id_producto`.
- **Cuadratura de stock:** el mayor riesgo es mezclar formatos en el inventario; las pruebas 4 y 6 lo cubren.
- **Pruebas existentes:** `backend/tests/*` y `useAppStore.test.ts` asumen 20 L y $3.500; deben actualizarse.
- **Esfuerzo estimado (fase 1):** BD y backend 1–2 días; frontend 1–2 días; pruebas 1 día.

## 7. Siguientes pasos

1. Enviar las preguntas de la sección 3 al cliente (responsable: PO).
2. Registrar la solicitud como PBI en Azure DevOps con estos criterios de aceptación.
3. Ajustar la propuesta con las respuestas y estimar en la planificación del sprint.

## 8. Fase 1 implementada

Supuestos usados mientras el cliente responde (el administrador los cambia en *Inventario → Stock por formato*, sin tocar código):

- Bidón de 10 L a **$2.000** y **0,5 cupos** en el furgón (dos de 10 L ocupan el espacio de uno de 20 L).
- Retornable, con el mismo ciclo que el de 20 L (pendiente de devolución, 30/60 días, rotos).
- Un formato por pedido.

| Capa | Cambio |
| :--- | :--- |
| Base de datos | `database/sprint5-formatos.sql`: el catálogo `producto` suma `litros`, `precio` y `cupos`; se agrega `BIDON_10`; `pedido.id_producto` (los pedidos anteriores quedan como 20 L); vistas `v_parada_cupos` y `v_carga_turno_producto`. |
| API | `GET /api/products` y `PATCH /api/products/:id` (solo administrador: precio, cupos y venta activa). El pedido toma formato y precio del catálogo en el servidor. Cada movimiento de inventario lleva el formato de su pedido; la salida exige llenos del mismo formato; el cierre descarga por formato; la capacidad se mide en cupos. |
| Panel | Selector de formato con precio en *Crear pedido* (el prellenado repite el formato anterior); formato visible en pedidos, despacho y app del chofer; carga del furgón en cupos; faltantes de llenos por formato; stock, embotellación y baja de rotos por formato. |
| Pruebas | `backend/tests/sprint5-formatos.test.mjs` (criterios 1, 2, 4, 5, 6 y 7) y casos nuevos en `frontend/src/store/useAppStore.test.ts`. |

Limitaciones conocidas:

- **Retiros que no distinguen formato:** cuando el chofer informa "N vacíos de entregas anteriores" en una visita, se descuentan los pendientes más antiguos del cliente sin importar si son de 20 L o de 10 L. Los retiros marcados uno a uno sí respetan el formato. Una parada solo de retiro cuenta un cupo por envase.
- Los indicadores y la exportación siguen sumando bidones sin separar por formato (pregunta 7 abierta).
