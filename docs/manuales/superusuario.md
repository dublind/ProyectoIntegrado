# Manual del superusuario

Este manual es para el dueño de la operación. En AguaMantra su perfil aparece como **Administrador / dueño**.

Las fotos son de una prueba con datos de ejemplo. En el día a día los nombres, montos y cantidades serán otros.

## Para qué sirve

Usted ve toda la operación del día y puede hacer el trabajo de oficina: pedidos, cobros, planificación, inventario y el mapa. Además, solo este perfil puede:

- Rellenar bidones vacíos y dejarlos listos para salir.
- Cambiar el precio y el espacio que ocupa cada formato en el furgón.
- Pausar o reanudar la venta de un formato.
- Dar de baja un bidón roto, después de revisarlo y sacarlo de la bodega.
- Dar de baja un envase que lleva 60 días sin volver.
- Abrir la app del chofer y registrar la ruta si hace falta.
- Crear choferes, cambiarles el nombre y la clave, y desactivarlos o volver a activarlos, desde el computador o el teléfono.
- Descargar el libro de movimientos desde la pantalla técnica del sistema.

Esa pantalla de choferes se llama **Equipo de reparto**. No crea la cuenta de ventas. Sí puede restablecer la clave de ventas desde ahí. Su propia clave se cambia con **Cambiar mi clave**, en la barra, con la clave actual. La contraseña con la que se instaló el sistema solo vale la primera vez: después cada persona usa la suya.

## Cómo entrar

1. Abra la dirección de AguaMantra en el navegador.
2. Escriba su usuario y su contraseña.
3. Presione **Entrar**.

En una instalación de prueba el usuario del dueño es `ignacio`. La contraseña se la entrega quien preparó esa copia. No la anote en papeles que viajen con el furgón.

![Pantalla de inicio de sesión](img/login.png)

Si el usuario o la contraseña no coinciden, la pantalla muestra **Usuario o contraseña incorrectos**. Corrija los datos y vuelva a intentar. Después de muchos intentos seguidos, el sistema pide esperar un minuto.

![Aviso de usuario o contraseña incorrectos](img/login-error.png)

Al entrar llega a **Indicadores operativos**. Abajo a la izquierda ve su nombre y el texto **Administrador / dueño**.

Para salir, presione el botón redondo que está al lado de su nombre. En el teléfono, ese botón queda en la barra de arriba.

La sesión dura 8 horas. Si el navegador le pide entrar de nuevo, vuelva a escribir usuario y contraseña.

Para cambiar su clave, presione **Cambiar mi clave** (abajo, junto a su nombre; en el teléfono, en la barra de arriba). Escriba la clave actual y la nueva, dos veces. Mínimo 10 caracteres. Las otras sesiones de su cuenta se cierran. La pantalla no muestra la clave después de guardarla.

## Qué aparece en el menú

En **Operación**:

- **Indicadores**
- **Pedidos** (el número rojo son pedidos por cobrar)
- **Planificación** (el número son pedidos pagados que todavía no tienen furgón y día)
- **Inventario**
- **Seguimiento**

En **Terreno**, solo usted ve **Equipo** y **App del chofer**. El perfil de ventas no tiene esos enlaces. Si esa persona abre `/equipo` o la app del chofer, vuelve a Indicadores.

En el teléfono la barra de abajo dice **Inicio**, **Pedidos**, **Plan**, **Stock**, **Mapa**, **Equipo** y **Chofer**. **Equipo** y **Chofer** solo aparecen en su cuenta.

Arriba, de izquierda a derecha:

- **Avisos**, con la cantidad sin leer.
- **En vivo**: el panel se actualiza con lo que registra el chofer.
- **Cuadratura OK**. Si algo no cuadra, el recuadro pasa a **Descuadre** y lleva a Inventario.
- **Stock total**, con los llenos disponibles y lo que va en ruta.

La franja de seis pasos (por cobrar, por planificar, en bodega hoy, en ruta, novedades, entregados hoy) es el recorrido del día. Presione un paso para ir a la pantalla donde se resuelve.

En un teléfono, el menú lateral pasa a una barra inferior.

## Indicadores

![Indicadores operativos del superusuario](img/superusuario-indicadores.png)

Sirve para ver el día de un vistazo. Las cifras salen de pedidos, entregas e inventario ya registrados. El mapa de seguimiento es una simulación y no entra en estos números. Esa frase está escrita en la propia pantalla.

1. Revise las cuatro tarjetas: pedidos del día, entregas del turno, pendientes y stock disponible. Cada tarjeta abre el módulo correspondiente.
2. En **Pedidos recibidos** elija **Hoy**, **7 días** o **Todos**.
3. Toque una barra de un día para ver solo esos pedidos. Tóquela otra vez para quitar el filtro.
4. Use **Mostrar más** si la lista queda corta.
5. En **Avance de la ruta** vea el orden de las paradas de hoy.
6. En **Qué requiere atención** revise cobros, pedidos sin asignar, ausencias, envases pendientes, no retornados de 30 días o más, y rotos que esperan baja.
7. **Actividad del día** muestra lo último que hizo la oficina o el chofer. Cuando el chofer registra algo, también aparece un aviso breve arriba.

## Pedidos y ventas

![Lista de pedidos](img/superusuario-pedidos.png)

Aquí se reciben los pedidos que llegan por WhatsApp, se confirma el pago y se manda el pedido al despacho.

1. Filtre por estado: **Todos**, **Pendiente pago**, **Por planificar**, **Programados**, **En ruta** o **Entregados**.
2. Busque por cliente, teléfono, dirección o código.
3. El ojo de cada fila abre el detalle: cliente, dirección, bidones, total, estado y, si existe, la incidencia.

### Crear un pedido

Presione **Crear pedido**.

![Formulario de pedido nuevo](img/superusuario-nuevo-pedido.png)

1. Si la persona ya compró antes, elíjala en **Cliente frecuente**. El formulario se llena con sus datos. Si debe envases, aparece un aviso: el chofer verá el retiro en la ruta. Si ya hubo una baja por no retorno, el formulario lo avisa en rojo. La nota escrita en la ficha la ve el perfil de ventas, que es quien autoriza el pedido nuevo.
2. Si es alguien nuevo, escriba nombre, teléfono de WhatsApp, dirección y comuna.
3. El teléfono debe ser un móvil chileno: +56 9 y 8 dígitos.
4. Algunas comunas suman un recargo de delivery. El total de abajo lo incluye.
5. Indique cuántos bidones de 20 L y de 10 L. Si pide los dos formatos, se crean dos pedidos y el delivery se cobra una sola vez.
6. Elija **Link Webpay Plus** o **Transferencia bancaria**.
7. Presione **Crear pedido y generar cobro**.

El aviso de confirmación incluye la promesa al cliente: **Su pedido será entregado mañana**. No se ofrece una hora fija.

### Confirmar el pago

- Si el medio es transferencia, presione **Validar transf.** Escriba el nombre del comprobante que recibió y presione **Aprobar y liberar a despacho**. La cuenta que aparece es la cuenta activa.

![Validar una transferencia](img/superusuario-transferencia.png)

- Si el medio es Webpay Plus y el pedido sigue por cobrar, el botón dice **Confirmar Webpay**. Ese botón no cobra en Transbank y no envía un link de pago real. Deja registrado un pago de simulación y el pedido queda listo para planificar. El cobro verdadero queda pendiente de la cuenta de la empresa con Transbank.

Un pedido ya pagado muestra **Asignar hoy**. Ese botón lo deja en el furgón de hoy, si hay cupo y llenos.

### Pedidos que necesitan autorización

Si el cliente tiene envases no retornados, o una nota por una baja a los 60 días, el pedido queda marcado **Requiere autorización**. Usted ve esa marca. El botón **Autorizar** solo lo tiene el perfil de ventas y coordinación. Ninguna autorización suma bidones al stock.

## Planificación y despacho

![Furgones del día y bodega central](img/superusuario-despacho.png)

Arriba están los furgones de hoy y la bodega central.

- **En bodega**: los pedidos ya tienen día y furgón. El chofer todavía tiene que confirmar la carga en su app. Si hay más de una parada, abra **Orden de visita** y suba o baje clientes antes de que el furgón salga.
- **En ruta**: ve cuántos llenos y vacíos van a bordo y cuántas paradas faltan. **Mapa** abre el seguimiento. **Cerrar ruta** se usa cuando el furgón ya volvió a bodega y usted revisó la descarga. También puede cerrarla el chofer desde su teléfono.
- **Cerrado**: la ruta de hoy ya se descargó. **Reabrir ruta** vuelve a dejarla disponible si el día todavía no pasó.
- **Libre hoy**: ese furgón no tiene pedidos para hoy.

### Rellenar bidones

En **Bodega central**, solo usted ve el formulario **Rellenar**.

1. Elija el formato (20 L o 10 L). Un vacío de 10 L solo vuelve a llenarse como 10 L.
2. Escriba cuántos bidones va a rellenar. No puede pasar la cantidad de vacíos de ese formato.
3. Presione **Rellenar**.

Esos vacíos pasan a llenos y quedan disponibles para despachar. El perfil de ventas ve los números, con el texto **El rellenado lo registra el administrador**, y no tiene el botón.

### Calendario de la semana

![Calendario por furgón y día](img/superusuario-planificacion.png)

1. A la izquierda están los pedidos pagados **Por planificar**.
2. Ordénelos por tiempo de espera, por lo más reciente o por cantidad de bidones. **Por comuna** los agrupa.
3. En el computador, arrastre un pedido a la celda del furgón y el día. En el teléfono, toque el pedido y después toque la celda.
4. La celda muestra los cupos usados y el máximo del día. Un bidón de 20 L ocupa 1 cupo. El de 10 L ocupa lo que esté guardado en Inventario (en la prueba, medio cupo).
5. Para sacar un pedido del día, arrástrelo de vuelta a la columna de la izquierda o presione la cruz del nombre.
6. **Cupos diarios** cambia la capacidad de ese furgón.
7. **Agregar furgón** pide patente, nombre o modelo, máximo diario y chofer. Si deja el chofer en blanco, queda el primer chofer activo.
8. Las flechas cambian de semana. **Hoy** vuelve a la semana actual.
9. No se puede planificar un día que ya pasó.

Si hoy faltan llenos de un formato, el encabezado del día lo avisa. No cargue bidones que no existen: primero hay que embotellar y dejar el pedido para el día siguiente.

### Novedades de la ruta

![Ausencias, saldos y roturas](img/superusuario-novedades.png)

- **Ausencias a reprogramar.** El chofer marcó que no había nadie. **Volver hoy** lo deja otra vez en la ruta. **Otro día** lo devuelve a la cola para planificarlo de nuevo. Una ausencia no es una deuda de envase.
- **Saldos de entregas parciales.** El cliente ya pagó y aceptó recibir menos. Al cerrar la ruta, el faltante queda por planificar, con el mismo pago. No se cobra de nuevo.
- **Roturas por clasificar.** El chofer informó la rotura. Presione **Clasificar a rotos** antes de cerrar la ruta. El bidón sale de lo disponible y sigue dentro del total físico hasta que usted autorice la baja.

## Inventario

![Cuadratura de bodega](img/superusuario-inventario.png)

Presione **Actualizar** si quiere una lectura nueva. La cuadratura se revisa con el libro de movimientos, incluidas las acciones del chofer.

Los cuatro bloques separan ideas distintas:

- **Disponibles para despacho**: llenos en bodega central.
- **Total físico en bodega**: llenos, vacíos y rotos que siguen en el local.
- **En furgones**: lo que va a bordo en este momento.
- **En clientes**: envases pendientes de devolución. Esos no están disponibles para vender.

La ecuación de más abajo suma llenos, vacíos, lo que va en furgones, pendientes y rotos. Las bajas definitivas quedan fuera de ese total.

### Precios, relleno y baja por formato

![Stock, precio y acciones de cada formato](img/superusuario-formatos.png)

Solo usted ve los botones de cada fila.

1. Para cambiar el precio o los cupos, edite el número y presione **Guardar**.
2. **Rellenar** convierte vacíos de ese formato en llenos (hasta 10 por vez en este botón).
3. **Baja de roto** abre una confirmación. Úsela cuando ya revisó el bidón y lo eliminó de verdad. El mensaje pide confirmar la inspección física y la baja de 1 bidón inservible.
4. **Pausar venta** deja de ofrecer ese formato en los pedidos nuevos. **Reanudar venta** lo vuelve a habilitar.

### Bodega de rotos y envases que no volvieron

![Rotos, pendientes y cuenta de transferencias](img/superusuario-pendientes.png)

En **Registro de la bodega de rotos** cada rotura queda anotada. Si todavía dice **Clasificar a rotos**, presiónelo. **Pendiente de baja** espera su autorización. **Baja autorizada** ya salió del total y el historial se conserva.

En **Envases pendientes de devolución**:

- Menos de 30 días: **Pendiente**.
- Desde los 30 días: **No retornó**.
- Desde los 60 días: **Baja disponible**. Solo usted ve **Dar de baja**.

**Programar retiro** crea una parada solo de retiro, sin cobro, para ponerla en el calendario. Si ya existe, la fila muestra el código de ese retiro.

La baja a los 60 días deja un mensaje en la ficha del cliente para el perfil de ventas. No suma stock. El sistema no da de baja solo: tiene que hacerlo usted, después de la revisión.

**Cuenta para transferencias** muestra la cuenta activa y cuántos comprobantes se han validado. En la prueba aparece una cuenta de demostración. Los datos reales de la empresa se cargan aparte. Todas las transferencias se abonan a la cuenta que está activa en esta pantalla.

## Seguimiento de flota

![Mapa de seguimiento, marcado como simulación](img/seguimiento-en-ruta.png)

El título dice **Mapa de furgones en ruta (simulación)**. Sobre el mapa se lee **Simulación · posiciones no reales**.

El dibujo sigue la ruta planificada del día. Avanza hacia la próxima parada y espera ahí hasta que el chofer confirma en su app. No es la posición GPS del furgón.

1. **Pausar** y **Reanudar** detienen o siguen la animación.
2. **x1**, **x4** y **x10** cambian la velocidad del dibujo.
3. Toque una tarjeta de furgón para centrarlo.
4. La leyenda distingue parada por entregar, entregada, cliente ausente y bodega central.

Si el cálculo por calles no está disponible, el recorrido es aproximado. La pantalla lo dice.

## Avisos internos

![Avisos internos](img/superusuario-avisos.png)

Presione **Avisos** en la barra de arriba.

Usted ve los avisos de la oficina y los de administración. El perfil de ventas ve solo los de oficina. El recuadro amarillo explica que los mensajes a clientes salen por WhatsApp cuando la cuenta de la empresa esté configurada. Mientras tanto, el aviso queda guardado aquí.

**Marcar como leído** quita el aviso de la lista de pendientes.

Ejemplos que puede encontrar: pago aprobado, pedido en camino, entrega, ausencia, envase por retirar, no retornado a los 30 días, y a los 60 días un aviso para que usted registre la baja.

## Equipo de reparto

En el menú, **Terreno → Equipo**. También puede abrir `/equipo`. Sirve para las cuentas de los choferes. En el teléfono se usa igual que en el computador: botones grandes y las tarjetas una debajo de la otra.

| Qué puede hacer | Dueño | Ventas y coordinación | Chofer |
| --- | --- | --- | --- |
| Ver Equipo de reparto | Sí | No. Vuelve a Indicadores | No. Vuelve a su ruta |
| Crear un chofer | Sí | No | No |
| Cambiar el nombre | Sí | No | No |
| Cambiar la clave del chofer | Sí | No | No |
| Restablecer la clave de ventas | Sí | No | No |
| Cambiar la clave propia | Sí | Sí, la suya | Sí, la suya |
| Desactivar o volver a activar | Sí | No | No |

![Equipo de reparto en el computador](img/equipo-escritorio.png)

![Equipo de reparto en el teléfono](img/equipo-movil.png)

Cada tarjeta muestra el nombre, el usuario, si está **Activo** o **Inactivo**, y los botones **Editar nombre**, **Cambiar clave** y **Desactivar** (o **Activar**).

### Crear un chofer

1. Presione **Nuevo chofer**.
2. Escriba el **Usuario**. Minúsculas, números, punto o guion, sin espacios. Si lo escribe con mayúsculas, queda en minúsculas. Debe tener entre 3 y 32 caracteres. El guion bajo también se acepta.
3. Escriba el **Nombre** que verá la oficina.
4. Escriba la **Clave**. Mínimo 10 caracteres. Entréguesela al chofer por un medio privado.
5. Presione **Guardar**.

El aviso dice **Chofer creado. Ya puede iniciar sesión.** Con ese usuario y esa clave entra directo a la app del teléfono.

![Formulario de chofer nuevo en el computador](img/equipo-nuevo-escritorio.png)

![Formulario de chofer nuevo en el teléfono](img/equipo-nuevo-movil.png)

Si el usuario ya existe, la pantalla avisa **Ya existe un usuario con ese nombre**.

### Cambiar el nombre

1. En la tarjeta, presione **Editar nombre**.
2. El usuario no se puede cambiar. Solo el nombre.
3. Presione **Guardar**. El aviso dice **Nombre actualizado.**

![Editar el nombre en el computador](img/equipo-nombre-escritorio.png)

![Editar el nombre en el teléfono](img/equipo-nombre-movil.png)

### Cambiar la clave

1. Presione **Cambiar clave**.
2. Escriba la clave nueva (mínimo 10 caracteres) y **Guardar**.
3. La clave anterior deja de servir en el acto y se cierran las sesiones abiertas de ese chofer. Avísele.

![Cambiar la clave en el computador](img/equipo-clave-escritorio.png)

![Cambiar la clave en el teléfono](img/equipo-clave-movil.png)

Si la clave es más corta, no se guarda.

### Desactivar y volver a activar

Desactivar no borra las rutas que el chofer ya hizo. Esa persona deja de poder entrar. Si tenía la sesión abierta, la siguiente acción le pide iniciar sesión de nuevo, y el ingreso tampoco funciona.

1. Presione **Desactivar**.
2. Lea el aviso: esa persona no podrá iniciar sesión y las rutas hechas se conservan.
3. Presione **Desactivar chofer**.

![Confirmación en el computador](img/equipo-desactivar-escritorio.png)

En el teléfono la confirmación sube desde abajo de la pantalla.

![Confirmación en el teléfono](img/equipo-desactivar-movil.png)

La tarjeta queda **Inactivo** y el botón pasa a **Activar**.

![Chofer inactivo, con el botón Activar](img/equipo-inactivo-escritorio.png)

**Activar** le devuelve el ingreso con la misma clave.

No se puede desactivar a un chofer que tiene una ruta en curso. El aviso dice **Este chofer tiene una ruta en curso. Ciérrala antes de desactivarlo.** Cierre esa ruta en Planificación, o pídale que la cierre en su teléfono, y vuelva a intentar.

![Aviso cuando la ruta sigue abierta](img/equipo-ruta-en-curso-escritorio.png)

Un chofer desactivado ve el mismo mensaje que una clave mala: **Usuario o contraseña incorrectos**. No dice “cuenta desactivada”.

## App del chofer

En el menú, **Terreno → App del chofer**. En el teléfono se ve igual que la app del chofer, con una diferencia: arriba a la izquierda hay una flecha para volver al panel. El chofer, en ese lugar, cierra su sesión.

Usted puede elegir cualquiera de los furgones. El chofer solo ve el suyo.

![Carga del furgón, abierta por el superusuario](img/superusuario-chofer-carga.png)

Si el furgón no tiene pedidos para hoy, la app dice **Sin ruta asignada**.

![Furgón sin pedidos para hoy](img/chofer-sin-ruta.png)

Cuando hay pedidos en bodega:

1. Revise la lista de paradas y presione **Carga lista · iniciar ruta**.
2. En cada parada confirme los llenos entregados y los vacíos recibidos. Si faltan vacíos, quedan pendientes de devolución.
3. **Navegar** abre Google Maps. **Llamar** marca el teléfono del cliente.
4. Si no pudo entregar con normalidad, use **Reportar novedad**: no hay nadie, o se rompió un botellón. No se pide foto.
5. Al terminar, **Llegué a bodega · cerrar ruta** y confirme la descarga.

El detalle de cada paso, con las mismas pantallas del teléfono, está en el manual del chofer. Lo que usted registre aquí lo ve la oficina al momento.

El botón **Online / Offline** guarda los cambios en el teléfono cuando no hay señal. Esos cambios se envían al reconectar. Mientras figuran como pendientes, la oficina todavía no los tiene confirmados.

## Pantalla técnica del sistema

No está en el menú del día a día. Se abre escribiendo `/sistema` al final de la dirección, con la sesión iniciada.

![Resumen de la pantalla técnica](img/superusuario-sistema.png)

Usted y el perfil de ventas ven Resumen, Clientes, Pedidos, Pagos, Despacho e Inventario. El chofer, en esta misma dirección, solo ve **Mi reparto**.

Úsela si necesita la ficha de clientes, el historial de un pedido o la exportación. El trabajo diario (cobrar, planificar, cuadrar y seguir la ruta) se hace en el menú principal.

En Inventario de esta pantalla, solo usted tiene **Exportar movimientos (CSV)**. En Pagos, la pantalla marca **Webpay: simulación local**.

## Problemas frecuentes

**No puedo entrar.** Revise usuario y contraseña. El mensaje exacto es **Usuario o contraseña incorrectos**. Si insiste muchas veces, espere un minuto.

**No veo la app del chofer.** Tiene que haber entrado con la cuenta del dueño. El perfil de ventas no tiene ese menú.

**Quise marcar Webpay como pagado a mano.** No se puede. El link lo confirma Transbank al volver el cliente. La revisión manual es solo para transferencias. Si el cliente dice que no pagó, el pedido sigue pendiente.

**El cliente no recibió el WhatsApp.** Los avisos internos sí se guardan. El mensaje al teléfono del cliente espera la cuenta de WhatsApp de la empresa. Coordine por el WhatsApp habitual mientras tanto.

**El mapa no coincide con la calle donde va el chofer.** El mapa es una simulación de la ruta planificada. Pregunte al chofer o mire el avance en Indicadores y en Planificación.

**La cuadratura dice Descuadre.** Abra Inventario y lea qué control falló. No ajuste números a mano: cada movimiento queda en el libro.

**Quiero dar de baja un envase y no aparece el botón.** La baja de un no retornado aparece a los 60 días, y solo en su perfil. Antes de eso el estado es Pendiente o No retornó. La baja de un roto está en la fila del formato, botón **Baja de roto**, después de clasificarlo.

**Autorizar un pedido con envases no devueltos.** Ese botón es del perfil de ventas. Usted ve la marca **Requiere autorización**. Autorizar, con o sin retorno, no agrega bidones al stock.

**La cuenta de transferencia cambió sola.** No debería. El programa abona todo a la cuenta activa y no rota al llegar a 45 comprobantes. Si ve otro número, no lo use: avise a quien mantiene el sistema.

**Quiero cambiar mi clave.** Use **Cambiar mi clave**. Pide la clave actual. Mínimo 10 caracteres.

**Quiero cambiar la clave de ventas.** En **Equipo**, tarjeta **Cuenta de ventas**, **Restablecer clave**. No pide la clave anterior. Avísela por un medio privado. Las sesiones abiertas de ventas se cierran.

**Quiero crear un chofer o cambiarle la clave.** Abra **Equipo**. Esa pantalla administra choferes y puede restablecer la clave de ventas. La suya se cambia con **Cambiar mi clave**.

**Desactivar no funciona y habla de una ruta en curso.** El furgón de esa persona todavía no cerró el día. Ciérrelo en Planificación y repita **Desactivar**.

**El chofer dice que su clave no entra.** Si lo desactivó, primero **Activar**. Si le cambió la clave, entréguele la nueva. El aviso en ambos casos es **Usuario o contraseña incorrectos**.

**El chofer trabajó sin señal.** Cuando vuelva a tener internet y la app esté en **Online**, los pendientes se envían. Un cambio guardado solo en el teléfono no significa que usted ya lo vio. Espere a que desaparezca el aviso de acciones por enviar.
