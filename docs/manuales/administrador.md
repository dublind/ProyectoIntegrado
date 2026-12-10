# Manual del administrador

Este manual es para quien recibe los pedidos, cobra y coordina el reparto. En AguaMantra el perfil aparece como **Ventas y coordinación**. En la instalación de prueba el usuario es `administrativo`.

El dueño es otro perfil. En la pantalla se llama **Administrador / dueño** y su manual es el del superusuario. Usted no rellena bidones, no cambia precios y no da de baja envases.

Las fotos son de una prueba con datos de ejemplo. Los nombres, montos y cantidades del día real serán otros.

## Para qué sirve

Usted lleva el pedido desde el WhatsApp hasta el furgón:

- Crea el pedido con los datos del cliente y el último pedido, si ya compró antes.
- Confirma la transferencia o registra la simulación de Webpay.
- Si el cliente tiene envases no retornados, coordina por WhatsApp y autoriza el pedido.
- Arma la semana: qué furgón sale qué día.
- Reprograma ausencias y clasifica las roturas que informa el chofer.
- Revisa inventario, pendientes y la cuenta donde deben llegar las transferencias.

Lo que solo puede hacer este perfil: **Autorizar** un pedido de un cliente con envases no retornados o con una nota de baja. El dueño ve la marca, pero el botón es suyo. Autorizar no suma bidones al stock.

Lo que este perfil no hace:

- Rellenar vacíos, cambiar precio o cupos, pausar la venta.
- Dar de baja un roto o un envase de 60 días.
- Abrir la app del chofer. Si escribe esa dirección, el sistema lo devuelve a Indicadores.
- Abrir **Equipo de reparto**. Si escribe `/equipo`, vuelve a Indicadores.
- Exportar el libro de movimientos. Eso está en la pantalla técnica y solo lo tiene el dueño.

Usted no crea choferes ni les cambia la clave. Pídale eso al dueño. Su propia clave sí: **Cambiar mi clave**, con la clave actual y una nueva de al menos 10 caracteres.

## Cómo entrar

1. Abra AguaMantra en el navegador.
2. Escriba el usuario y la contraseña que le entregaron.
3. Presione **Entrar**.

![Inicio de sesión](img/login.png)

Si los datos no coinciden, verá **Usuario o contraseña incorrectos**.

![Usuario o contraseña incorrectos](img/login-error.png)

Al entrar llega a **Indicadores operativos**. Abajo a la izquierda el nombre del perfil es **Ventas y coordinación**. No verá la sección **Terreno** ni **App del chofer**.

Para salir, use el botón redondo al lado de su nombre. La sesión dura 8 horas.

En el teléfono el menú pasa a una barra en la parte inferior de la pantalla.

## El recorrido del día

La franja de arriba marca el orden del trabajo:

1. **Por cobrar**: confirmar el pago.
2. **Por planificar**: llevar el pedido a un furgón y un día.
3. **En bodega hoy**: el chofer todavía debe cargar y salir.
4. **En ruta**: seguir el avance.
5. **Novedades**: ausencias y entregas parciales.
6. **Entregados hoy**: al volver el furgón, cerrar la ruta en bodega.

## Indicadores

![Indicadores, perfil de ventas y coordinación](img/administrador-indicadores.png)

El subtítulo dice **Resumen del día para el dueño**. Es la misma pantalla para los dos perfiles de oficina. Las cifras usan pedidos, entregas e inventario ya registrados. El mapa no alimenta estos números.

1. Toque una tarjeta para ir a pedidos, despacho o inventario.
2. En **Pedidos recibidos** elija **Hoy**, **7 días** o **Todos**, o toque la barra de un día.
3. **Qué requiere atención** junta cobros, pedidos sin furgón, ausencias, envases pendientes, no retornados de 30 días o más, y rotos que esperan baja.
4. **Actividad del día** se actualiza cuando usted o el chofer registran algo. Si el chofer marca una entrega, también aparece un aviso breve.

## Pedidos y ventas

![Pedidos y ventas](img/administrador-pedidos.png)

1. Filtre por estado o busque por cliente, teléfono, dirección o código.
2. El ojo abre el detalle del pedido.

### Registrar lo que pidieron por WhatsApp

Presione **Crear pedido**.

![Registrar pedido](img/administrador-nuevo-pedido.png)

1. Si es un cliente frecuente, selecciónelo. Se rellenan nombre, teléfono y dirección. Si debe envases, el aviso se lo dice: el chofer verá el retiro en la ruta.
2. Si a ese cliente ya se le dio de baja un envase por no retorno, el formulario lo avisa en rojo y pide exigir la devolución antes del pedido nuevo. La nota escrita en la ficha (el texto que dejó la baja) llega a su perfil. El dueño ve el aviso rojo del formulario cuando hay bajas en el historial, y no recibe ese texto de la ficha.
3. Complete teléfono, dirección y comuna. El teléfono es un móvil chileno: +56 9 y 8 dígitos.
4. Indique bidones de 20 L y de 10 L. Dos formatos generan dos pedidos. El delivery se cobra una sola vez. El recargo depende de la comuna y lo calcula el sistema.
5. Elija **Link Webpay Plus** o **Transferencia bancaria**.
6. Presione **Crear pedido y generar cobro**.

La confirmación incluye el texto para el cliente: **Su pedido será entregado mañana**. No prometa una hora.

### Cobrar

**Transferencia.** Presione **Validar transf.** Revise el monto y la cuenta de abono. Escriba el comprobante que le enviaron y presione **Aprobar y liberar a despacho**.

![Validar transferencia](img/administrador-transferencia.png)

**Webpay Plus.** Si el pedido sigue por cobrar, el botón se llama **Confirmar Webpay**. No abre un pago real de Transbank y no envía un link al cliente. Deja una simulación identificada y el pedido pasa a poder planificarse. Use el WhatsApp de siempre para el cobro real hasta que la empresa conecte Transbank. En la lista, un pedido con ese medio dice **Webpay Plus**.

**Asignar hoy** pone un pedido ya pagado en el furgón de hoy, si alcanza el cupo y hay llenos.

### Autorizar cuando hay envases no retornados

Este paso es suyo.

El botón **Autorizar** aparece en la fila cuando el cliente tiene envases en estado no retornaron, o una nota por una baja anterior, y el pedido no está cancelado ni entregado. En la prueba de las fotos no había un cliente en esa situación, por eso la ventana no sale en las imágenes. Cuando corresponda, el botón está en la columna **Acción**.

1. Coordine con el cliente por WhatsApp.
2. Presione **Autorizar**.
3. Escriba el motivo o el acuerdo. Sin ese texto los botones quedan apagados.
4. Elija **Autorizar con retorno** si devolverá los envases en esta entrega, o **Autorizar sin retorno** si acordaron seguir sin esos envases.
5. Ninguna de las dos opciones suma stock. No se anota un retorno que no ocurrió.

Si usted no autoriza, el dueño ve la marca **Requiere autorización** y no puede apretar el botón.

## Planificación y despacho

![Furgones de hoy](img/administrador-despacho.png)

Arriba ve cada furgón:

- **En bodega**: ya está planificado. El chofer confirma la carga en su teléfono. Con más de una parada, abra **Orden de visita** y cambie el orden con las flechas antes de que salga.
- **En ruta**: llenos y vacíos a bordo, paradas que faltan, botón **Mapa** y botón **Cerrar ruta**. Cierre la ruta cuando el furgón volvió y revisó la descarga en bodega. El chofer también puede cerrarla desde su app.
- **Cerrado**: **Reabrir ruta** si el día aún no pasó y hay que corregir.
- **Libre hoy**: sin pedidos ese día.

En **Bodega central** usted ve llenos y vacíos. El texto dice **El rellenado lo registra el administrador**. Usted no convierte vacíos en llenos. Si faltan llenos para lo planificado, avise al dueño para que rellene, o deje el pedido para cuando haya stock. No cargue bidones que no están.

### Armar la semana

![Calendario de la semana](img/administrador-planificacion.png)

1. Los pedidos pagados esperan en **Por planificar**.
2. Puede ordenarlos por espera, por fecha o por cantidad, y agruparlos **Por comuna**.
3. Arrastre el pedido al furgón y al día. En el teléfono, toque el pedido y después la celda.
4. Mire los cupos. Si la celda se llena, ese furgón no admite más ese día.
5. Quite un pedido con la cruz o soltándolo de nuevo en la columna izquierda.
6. Cambie **Cupos diarios** si la capacidad del vehículo cambió.
7. **Agregar furgón** pide patente, nombre, máximo diario y chofer.
8. Pase de semana con las flechas. **Hoy** vuelve a la semana en curso.

Si el día de hoy avisa que faltan llenos, no deje esa carga como si ya existiera.

### Cuando el chofer informa algo

![Ausencias, saldos y roturas](img/administrador-novedades.png)

- **Ausencias.** **Volver hoy** lo deja en la misma ruta. **Otro día** lo devuelve a por planificar. La oficina coordina si el chofer regresa hoy o mañana. No es una deuda de envase.
- **Saldos de entregas parciales.** El cliente aceptó recibir menos y el pago original se mantiene. Al cerrar la ruta, el faltante queda para otro turno. No cobre otra vez.
- **Roturas por clasificar.** Presione **Clasificar a rotos**. El bidón pasa a la bodega de rotos. Sigue contando en el total físico. La baja definitiva la hace el dueño, después de revisar y eliminar el envase.

## Inventario

![Inventario](img/administrador-inventario.png)

**Actualizar** vuelve a leer los números. Si la barra dice **Descuadre**, esta pantalla explica qué control falló.

- **Disponibles**: llenos que puede despachar.
- **Total físico en bodega**: llenos, vacíos y rotos que siguen en el local.
- **En furgones**: lo que va a bordo, en vivo.
- **En clientes**: envases pendientes de devolución. No están a la venta.

### Lo que usted puede leer y lo que no puede cambiar

![Stock por formato, sin botones de precio ni baja](img/administrador-formatos.png)

Usted ve formato, llenos, vacíos, lo que va en furgones, rotos, precio y cupos. No ve **Guardar**, **Rellenar**, **Baja de roto** ni **Pausar venta**. Esos botones son del dueño.

Un vacío de 10 L no se mezcla con uno de 20 L.

### Rotos, pendientes y cuenta

![Bodega de rotos, pendientes y cuenta](img/administrador-pendientes.png)

En la bodega de rotos, si una fila dice **Clasificar a rotos**, presiónelo. **Pendiente de baja** espera al dueño. Usted no autoriza esa baja.

En **Envases pendientes de devolución**:

- Hasta 29 días: **Pendiente**.
- Desde 30 días: **No retornó**. Le llega un aviso interno para coordinar por WhatsApp.
- Desde 60 días: **Baja disponible**. El botón **Dar de baja** no le aparece. Lo usa el dueño. Después queda un mensaje en la ficha del cliente para usted, y hay que exigirle el retorno antes de un pedido nuevo.

**Programar retiro** crea una parada sin cobro para ponerla en el calendario. Si ya hay un retiro abierto, la fila muestra su código.

**Cuenta para transferencias** es la cuenta activa. Dígale al cliente que transfiera a esa cuenta. En la prueba el nombre es de demostración. Cuando la empresa cargue la cuenta real, aquí aparecerá ese número.

## Seguimiento

![Mapa de simulación](img/administrador-seguimiento.png)

El título dice que es una simulación. El letrero del mapa dice **Simulación · posiciones no reales**.

Sirve para ver el orden del día: el dibujo avanza a la próxima parada y se queda ahí hasta que el chofer confirma. No es el GPS del furgón.

**Pausar**, **x1**, **x4** y **x10** solo cambian la animación. Toque la tarjeta de un furgón para centrarlo.

Cuando todas las paradas están listas, la tarjeta puede decir que el chofer llegó a bodega y debe cerrar la ruta. Ciérrela en **Planificación** o pídale al chofer que la cierre en su teléfono. Los llenos que no se entregaron y los vacíos recogidos vuelven al stock al cerrar.

## Avisos

![Avisos para la oficina](img/administrador-avisos.png)

Presione **Avisos**. Usted ve los avisos dirigidos a la oficina. El dueño también ve los que van a administración, por ejemplo la baja de los 60 días.

El recuadro amarillo lo dice: los mensajes al cliente salen por WhatsApp cuando esté configurado. Hasta ese momento, coordine por el WhatsApp de la empresa y use estos avisos como registro interno.

**Marcar como leído** cuando ya lo atendió.

## Pantalla técnica

No está en el menú. Con la sesión abierta, puede escribir `/sistema` al final de la dirección.

![Pantalla técnica, perfil de ventas](img/administrador-sistema.png)

Ahí hay Resumen, Clientes, Pedidos, Pagos, Despacho e Inventario. En Pagos se lee **Webpay: simulación local**. La nota de no retornados de un cliente se muestra en su ficha en esta pantalla.

El día a día se hace en Indicadores, Pedidos, Planificación, Inventario y Seguimiento. Esta pantalla es un apoyo para fichas, historial y pagos.

## Equipo de reparto

Esa pantalla es del dueño. En su menú no aparece **Equipo**. En el teléfono tampoco está en la barra de abajo.

Si necesita un chofer nuevo, un cambio de nombre, una clave nueva, o que alguien deje de entrar, pídaselo al dueño. Él lo hace en **Equipo de reparto**, desde el computador o el teléfono.

| Qué puede hacer | Dueño | Usted (ventas y coordinación) | Chofer |
| --- | --- | --- | --- |
| Ver y usar Equipo de reparto | Sí | No | No |
| Crear, editar, cambiar clave, desactivar o activar un chofer | Sí | No | No |

## Problemas frecuentes

**Entré y no veo la app del chofer.** Es lo esperado. Esa app es del chofer y del dueño. Usted arma la ruta; ellos la recorren.

**El botón de rellenar no está.** Lo usa el dueño. Usted ve cuántos vacíos hay y el texto **El rellenado lo registra el administrador**.

**Confirmé Webpay y no llegó plata.** Ese botón no cobra. Es una simulación. El dinero real entra por transferencia validada o, más adelante, por Transbank cuando la empresa lo conecte.

**El cliente no recibió el mensaje de WhatsApp.** El aviso interno sí queda en **Avisos**. El envío al teléfono del cliente espera la cuenta de la empresa. Mientras tanto, escríbale por el WhatsApp habitual.

**No me deja autorizar y el pedido dice que lo requiere.** Tiene que ser su usuario de ventas. Escriba el motivo. Si el pedido ya está entregado o cancelado, el botón no sale.

**Autoricé sin retorno y el stock no subió.** Es la regla. La autorización deja seguir el pedido. No inventa envases en bodega.

**El mapa muestra el furgón en un lugar y el chofer va en otro.** El mapa simula la ruta del día. Mire las paradas en Indicadores o llame al chofer.

**Aparece Descuadre.** Abra Inventario y lea el control en rojo. No cambie cifras a mano.

**Quiero dar de baja un roto o un envase de 60 días.** Ese paso es del dueño, después de la revisión física. Usted clasifica la rotura y coordina el retorno.

**La cuenta del comprobante no es la de siempre.** Mire la cuenta activa en Inventario y en la ventana de la transferencia. El programa no cambia de cuenta al acumular comprobantes. Si el número no es el de la empresa, avise a quien mantiene el sistema.

**Quiero cambiar mi clave.** Presione **Cambiar mi clave**. Hace falta la clave actual. El dueño también puede restablecer la suya desde **Equipo** si usted no puede entrar.

**Necesito un chofer nuevo o cambiarle la clave.** Eso lo hace el dueño en **Equipo**. Usted no tiene ese menú. Si abre `/equipo`, vuelve a Indicadores.

**El chofer dice que ya marcó la entrega y aquí no aparece.** Si estaba sin señal, el cambio está en su teléfono hasta que vuelva a **Online**. Cuando se envía, lo verá en Actividad y en la ruta.
