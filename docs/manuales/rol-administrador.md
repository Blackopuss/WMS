# Manual del Administrador

El Administrador opera todo lo contratado y configura la empresa y el equipo, pero **no** contrata, cancela, cambia el método de pago ni transfiere la titularidad (eso es del [titular](rol-titular.md)). Antes lee [lo común](comun.md).

## Cómo entras
Correo y contraseña, con **verificación en dos pasos obligatoria**. Nunca con PIN.

## Lo que ves en el menú
Inicio, Tareas, Recepción, Pedidos, Producción (si está contratada), Inventario, Movimientos, Conteos, Incidencias, Compras y Configuración.

## Tus tareas de administración (Configuración)

En una empresa nueva, **Configuración › Configuración inicial** (y **Configura tu empresa** en Inicio, hasta el primer movimiento) te lleva paso a paso por almacén, ubicaciones, equipo, cómo trabaja tu almacén, productos y existencias; cada paso abre la pantalla de siempre y se puede saltar. Detalle en el manual del [titular](rol-titular.md#primeros-pasos-con-una-empresa-nueva).

### Equipo (`Configuración › Equipo`)
- **Invitar persona:** correo, roles (casillas) y, si quieres, almacenes o zonas. Le llega un enlace que vence en 7 días. Cuenta como un lugar del plan aunque esté pendiente.
- **Cambiar roles de <nombre>** (aplica al instante) y **Cambiar almacenes de <nombre>** (limita a una persona a ciertos almacenes o zonas: fuera de eso no ve nada).
- **Desactivar a <nombre>:** pierde el acceso y se cierran sus sesiones en esta empresa. Tiene **Reactivar**.
- **Reenviar** o **Cancelar** invitaciones.
- Abre una persona para ver sus **sesiones abiertas**, cerrarlas (**Cerrar sesión**, **Cerrar todas sus sesiones**) y ver su **Historial de accesos**.
- Reglas que te protegen y al titular: no cambias al titular, no te cambias tus propios roles y los roles de otro administrador solo los cambia el titular.

### Almacenes y ubicaciones
- **Configuración › Almacenes:** **Crear almacén** (nombre, código corto sin espacios, dirección). **Archivar almacén** solo si está vacío (sin existencias, pedidos sin terminar ni tareas). Un almacén archivado no recibe nada. Los archivados aparecen al pie, en **Archivados** (con **Tiene existencias** si quedó algo dentro); al abrir uno, **Reactivar almacén** lo devuelve con las ubicaciones que tenía al archivarse, si cabe en tu plan. No vuelven las terminales, los equipos ni las llaves de la API que se quitaron. No se hace desde una terminal con PIN.
- **Configuración › Ubicaciones:** **Agregar ubicación** (nivel, nombre, **Código** que se escanea, **Uso**, capacidad y restricciones opcionales), **Cambiar niveles**, **Imprimir etiquetas**, mover, archivar y reactivar. Una ubicación solo se archiva vacía.

### Operación (`Configuración › Operación`)
Aquí eliges cómo trabaja tu empresa; lo que no cambies queda en su valor por omisión. Los principales:
- **Surtido:** de dónde se surte primero (más existencias, menos existencias o el lote más antiguo; lo que caduca antes siempre sale primero), si se surten lotes caducados, y si es **Pedido por pedido** o **Por olas**.
- **Acomodo:** si cada quien reubica lo que llega o se crean **tareas de acomodo**; qué lugar se recomienda; si lo que llega para un pedido que espera va directo a preparación.
- **Pedidos:** si lo que le falta a un pedido al liberarlo **Queda pendiente** (como siempre) o **Se pide a producción** (con Producción: nace la solicitud de producción del producto con receta y el pedido no sale hasta que llegue o alguien deje de esperar; pon el área en la receta si el almacén tiene varias).
- **Tarimas y cajas**, **Verificar y empacar pedidos**, **Datos del transporte al despachar**, **Devoluciones sin pedido**.
- **Entradas** (aviso de entrada repetida), **Ubicaciones** (qué pasa al pasar la capacidad), **Lotes** (avisar de lotes por caducar).
- **Fotos:** al reportar un problema y al entregar una tarea (sin foto, opcional u obligatoria).
- **Conteos:** clasificación ABC y cuándo pedir revisión de un conteo con diferencias grandes.
- **Reposición de surtido**, **Etiquetas**, **Avisos** (hora del resumen diario y si hay avisos por correo), **Equipos**, y, con módulos contratados, **Producción** y **Calidad**.
Cada cambio queda en la bitácora.

### Otras pantallas de Configuración
- **Autorizaciones › Reglas de aprobación:** por cada tipo (ajuste de existencias, aplicar conteo, solicitud de compra) activas **Pide autorización**, eliges **Quién autoriza** y si quien lo pide puede autorizarlo él mismo. Las solicitudes se ven en **Configuración › Solicitudes** (`Aprobaciones`).
- **Campos personalizados:** datos propios de productos, ubicaciones y proveedores (texto, número, fecha, lista, sí o no). Nada se borra: se archiva.
- **Procesos:** etapas que sigue cada documento (hoy el embarque y la orden de producción) y qué áreas las hacen; **Guardar borrador** y **Publicar**.
- **Equipos del almacén:** montacargas y demás equipos, con mantenimiento; **Tipos de equipo** los nombras tú.
- **Terminales compartidas:** para registrar una tableta del piso, entra desde ese mismo dispositivo y toca **Registrar este dispositivo**. Ahí también se elige quién puede entrar con PIN, el largo del PIN y el tiempo de inactividad.
- **API y webhooks:** llaves para otros sistemas (se muestran una sola vez, nunca tienen más permisos que tú) y destinos de avisos.
- **Bitácora:** quién cambió qué y cuándo (no se puede editar).
- **Mi plan:** solo consulta (cupos, módulos, vigencia).

### Datos del catálogo
En **Inventario**: **Agregar producto**, **Importar Excel**, **Descargar en Excel**, **Cambiar estado**, **Desechar** (solo lo dañado o rechazado, con motivo; no se reversa), tarimas, etiquetas, reposición. En **Movimientos**: **Corregir existencias**, **Saldo inicial** y **Reversar** (siempre con motivo).

## Sugerencias de reubicación
**Inventario › Sugerencias de reubicación** (pantalla «Sugerencias de reubicación»): lo que conviene mover en tu almacén y en tus zonas, con una línea de por qué: **Acercar a surtido** (lo que sale seguido y no tiene lugar de surtido), **Sacar de surtido** (lo que no se ha movido y ocupa un lugar de surtido) y **Juntar** (el mismo producto y lote repartido en varias ubicaciones de almacenaje). **Crear tarea** hace una tarea de traslado normal con lo que el sistema decide en ese momento; **Ver la tarea** la abre. Lo que ya tiene una tarea en camino no se vuelve a sugerir. Qué se sugiere se ajusta en Configuración › Operación, en «Sugerencias de reubicación».

## Indicadores del almacén
Los indicadores son parte del módulo **Analítica** (MOD-C1): sin él no aparecen, y con su derecho vencido cada pantalla dice «El derecho de Analítica venció» hasta renovarlo. **Rendimiento por zona**, **De recibir a acomodar** y **Comparar almacenes** necesitan además **Almacén avanzado**.

**Inventario › Indicadores** (pantalla «Indicadores»; también el enlace **Indicadores** junto a **Lo que se hizo hoy** en Inicio): de un periodo (**7 días**, **30 días**, **90 días**, **Este mes**, **Mes anterior**, o fechas en **Más filtros**), pedidos completos y a tiempo, tiempo de surtido, **De recibir a acomodar**, exactitud, **Productos de mayor movimiento** con su rotación y días de inventario, **Sin movimiento**, **Rendimiento por persona** y **Rendimiento por zona**. Toca un producto o una persona para ver solo lo suyo (**Quitar** lo deshace). Con varios almacenes, eliges cuál en **Más filtros**. Desde una terminal con PIN no ves **Rendimiento por persona**. Con costos ves además el valor de lo que salió y de lo que no se mueve. Arriba, **Comparado con el periodo anterior** pone cada cifra principal junto a la del periodo anterior y su cambio. Si alcanzas más de un almacén, **Comparar almacenes** los pone lado a lado (**Ver un almacén** regresa); quien ve toda la empresa tiene además la fila **Toda la empresa**. Al pie, **Descargar en Excel** o **Descargar en CSV** baja lo que estás viendo (no desde una terminal con PIN). En **Lo que se hizo hoy**, **Trabajo abierto por persona** dice cuántas tareas sin terminar tiene cada quien en tu almacén y cuántas con problema; toca una persona para ver sus tareas en **Tareas › Abiertas** (**Ver todas las abiertas** quita el filtro).

### Verificar lo producido (WMS-30B)
Si la empresa tiene Producción **sin Calidad**, también verificas lo producido: desde **Inventario › Por inspeccionar**, toca el renglón e **Iniciar verificación**; cuenta, reparte lo contado (**Aprobadas**, rechazadas, dañadas, en cuarentena o a restauración) y di qué pasó con lo que falta (con foto). **Con Calidad**, lo hace el Inspector y lo que está en una verificación abierta no se puede cambiar con **Cambiar estado**; lo demás lo sigues liberando como siempre.

## Indicadores de producción y calidad
Si la empresa tiene Producción: **Producción › Indicadores de producción** (enlace **Indicadores de producción** bajo el título de Producción): de un periodo (**7 días**, **30 días**, **90 días**, **Este mes**, **Mes anterior**, o fechas en **Más filtros**) y de tu almacén (con varios, eliges cuál en **Más filtros**): órdenes cerradas **Completas**, **A tiempo** (contra su día de entrega) y **Completas y a tiempo**, **De liberar a cerrar**, **De liberar al primer reporte** y **Canceladas**; **Lo producido** por producto (buenas, malas y **Rendimiento**), **Merma de material**, **Material contra receta** (de las órdenes cerradas: lo que pide la receta para las buenas contra lo que se usó) y **Por área**. Arriba, **Comparado con el periodo anterior**. Solo cuentan las áreas que alcanzas. Con costos ves además el valor de lo producido, su costo por unidad y el valor de la merma.

Si además tiene Calidad: **Calidad › Indicadores de calidad** (enlace **Indicadores de calidad** en **Verificaciones** y bajo el título de Producción): de un periodo y de tu almacén, **Aprobadas a la primera** (verificaciones decididas sin rechazos ni faltantes), **Con defectos**, **Abiertas ahora**, **De iniciar a decidir** y **De reportar a decidir**; **Por origen**, **Por producto** (esperado, aprobado y no aprobado) y **Por defecto**. Arriba, **Comparado con el periodo anterior**. Solo cuentan los lugares que alcanzas.

## Automatizaciones

En **Configuración › Automatizaciones** creas reglas que se leen como una frase: «**Cuando** un lote está por caducar, **en** un almacén, **si** ya caducó, **entonces** bloquear el lote y avisar a Supervisor de almacén». Botón **Crear automatización**: eliges qué la activa (existencias que cambian de estado, existencias corregidas, mercancía que llega o se rechaza, un producto en o bajo su mínimo, un lote por caducar, una tarea sin tomar, un pedido que no salió en su día), en qué almacén, las condiciones y de una a tres acciones (**Avisar**, **Abrir una incidencia**, **Abrir un conteo de la ubicación** y, solo con lotes por caducar, **Bloquear el lote**). Avisar, abrir una incidencia y abrir un conteo se hacen una vez por lote, tarea o pedido; **Bloquear el lote** se repite cada hora mientras el lote siga por caducar y le quede algo libre (lo apartado para un pedido nunca se bloquea). La regla actúa a tu nombre y con tus permisos: si dejas de poder hacer lo que pide, se apaga sola y avisa. En su ficha ves el historial (qué pasó y qué hizo, o por qué no; si hay muchísimo por revisar, dice «No se terminó de revisar» o «No se alcanzó a revisar» y la siguiente revisión sigue donde se quedó), **Editar automatización**, **Apagar** o **Encender** y **Archivar**. Hasta 20 por empresa. Solo la ve quien no está limitado a almacenes o zonas.

## Lo que no puedes hacer
- Si el titular te limitó a algunos almacenes o zonas: **Operación**, **Reglas de aprobación**, **Campos personalizados**, **Lotes de lo producido** y los ajustes de **Terminales** y **Equipos del almacén** los ves en solo lectura, con la nota «Esto vale para toda la empresa: lo cambia quien no está limitado a un almacén.». En **Equipo** solo cambias roles, desactivas, reactivas o cierras sesiones de personas que trabajan dentro de tus almacenes o zonas; a alguien sin límite lo cambia el titular.
- Contratar módulos, cambiar de plan, cancelar, cambiar el método de pago, dar acceso a soporte: es del [titular](rol-titular.md). Transferir la titularidad la hace el titular en **Configuración › Titularidad de la empresa**. Si te la ofrece, recibes un aviso y la misma opción aparece en **Configuración** (**Te ofrecen la empresa**): ahí ves qué cambia y la aceptas con tu contraseña y el código de tu app de dos pasos (**Aceptar la empresa**) o la rechazas (**Rechazar**). Al aceptar dejas de tener roles y de estar limitado a almacenes o zonas, porque el titular puede todo.
- Entrar con PIN.
- Cambiar al titular o tus propios roles.

## Si algo falla
**Reportar un problema** ([común](comun.md), sección 8) es para problemas del almacén. Para pedir ayuda con el sistema, abre un ticket en **Configuración › Tickets de soporte** con **Nuevo ticket** (**Asunto**, **¿De qué se trata?**, **¿Qué tan urgente es?**, **Cuéntanos qué pasa** y hasta 3 **Imágenes**) y toca **Enviar ticket**; sigue la conversación en el mismo ticket (**Enviar respuesta**, **Cerrar ticket**, **Reabrir ticket**). Ves también los tickets que abrió el titular u otra persona de la Administración, y la respuesta llega a la campana (**Respuestas de soporte**). Las imágenes quedan **En revisión de seguridad: todavía no se puede descargar**. Para el sistema mismo (servidor, respaldos), ver los manuales de [instalación](instalacion.md), [actualización](actualizacion.md) y [respaldo y restauración](respaldo-y-restauracion.md).

Vigente al 2026-12-07 (Analítica y Almacén avanzado como módulos aparte: MOD-C1; tickets de soporte: WMS-107; configuración de toda la empresa y equipo con alcance: WMS-93 y WMS-94; configuración inicial: WMS-43; indicadores: WMS-32; reactivar un almacén: WMS-85; tableros: WMS-34; sugerencias de reubicación: WMS-65; titularidad: WMS-90; automatizaciones: WMS-64; verificación: WMS-30B; pedido ligado a producción: WMS-79; indicadores de producción y calidad: WMS-33)
