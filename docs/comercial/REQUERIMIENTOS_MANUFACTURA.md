# Requerimientos nuevos: prospecto de manufactura (crates)

Fecha: 2026-12-01. Estado: **propuesta**, antes de la entrevista formal. Nada de esto está abierto ni implementado.

Origen: plática informal con un prospecto que fabrica crates de madera. Lo que contó está en la sección 1. Lo que WARESYS ya resuelve está en `CATALOGO_FUNCIONES.md`; aquí solo va **lo que falta**, como pasos futuros que se cobran aparte si el cliente los quiere.

## 1. Lo que contó el prospecto

- Fabrican crates de madera. Cada crate lleva unos **2,000 números de parte**: tornillos, rondanas, pegamento, foam, acero, madera en distintos cortes.
- El cliente les manda una **push order por correo, en PDF**. Hoy alguien tiene que capturarla; quieren subir el PDF como evidencia y capturar a mano lo que se va a hacer. Después de eso, todo debe correr solo.
- Flujo: almacén de materia prima → producción (tareas, código de barras, fotos) → subensamble → calidad → inventario o embarque. **Cada área valida a la anterior.**
- En embarque se escanea **cada pieza fabricada** para poder subirla al camión.
- El cliente puede regresar el crate para **restaurarlo**: se vende en 100 y la restauración cuesta 1. El dueño quiere una **política: a partir de X restauraciones ya no se restaura** (para que se compre uno nuevo).
- Compras debe recibir **alertas por correo** de materiales por acabarse. A futuro, **compra automática** con los proveedores de siempre: Compras solo autoriza y revisa el mensaje.
- El dueño quiere un **tablero en tiempo real** con gráficas del día, la semana, el mes y el año: quién movió qué, qué se está haciendo, quién baja la producción, quién está atascado, por qué hay mal rendimiento y **dónde se pierde dinero**.
- Referencia de precio: les cotizaron SAP Business One en **1.5 millones de pesos al año**.

## 2. Qué ya resuelve WARESYS de esa lista

| Pide | Estado |
| --- | --- |
| Capturar el pedido a mano y que lo demás corra solo | Ya existe: al liberarlo aparta lo que hay y manda a producir lo que falta (WMS-79) |
| Materia prima a producción | Ya existe: tareas «Surtir a producción» |
| Producción con tareas, código de barras y fotos | Ya existe: órdenes asignadas, reporte con foto y lote, etapas con foto |
| Cada área valida a la anterior | Ya existe: motor de procesos con etapas, candado y relevo entre áreas |
| Calidad pasa a inventario o embarque | Ya existe: verificación de Calidad, acomodo, apartado para el pedido |
| Crate devuelto a restauración | Ya existe: devolución con la misma serie, estado «En restauración», orden de reproceso |
| Alertas de materiales por acabarse por correo | Ya existe: resumen diario y automatización «existencias bajas», con correo opcional |
| Sugerencias de compra por proveedor y envío de la orden por correo | Ya existe |
| Indicadores de almacén, producción y calidad; rendimiento por persona | Ya existe (tablas, hasta 92 días) |

## 3. Pasos nuevos propuestos

Los números `WMS-114` en adelante son **tentativos**: se asignan al abrirse. Cada paso se construye como **función general con ajustes por empresa** (regla 11 del fundador), no como código solo para este cliente: así se vende después a otras empresas.

Horas: esfuerzo estimado de desarrollo, pruebas, revisión y documentación (*supuesto*; se afinan con el diagnóstico). Precio al cliente: ver sección 4.

### WMS-114. Límite de restauraciones por pieza

- **Para qué:** que un producto reparable solo pueda restaurarse X veces.
- **Flujo:** cada producto controlado por serie lleva un contador de restauraciones (derivado de sus devoluciones y reprocesos, no guardado a mano). El producto tiene un límite opcional; la empresa tiene un valor por omisión (apagado). Al recibir una devolución, la ficha dice «Restaurado 3 de 5 veces». Al llegar al límite, la decisión «A restauración» no se ofrece y el servicio la rechaza: solo queda dañado, rechazado o desechar. Reporte de piezas por número de restauraciones.
- **Depende de:** que cada crate tenga número de serie o etiqueta propia (pregunta de la entrevista).
- **Listo cuando:** una serie que llegó al límite no puede mandarse a restauración por ninguna vía (devolución, cambio de estado, verificación de Calidad, orden de reproceso).
- **Tamaño:** chico, **30 a 50 h**.

### WMS-115. Adjuntar documentos al pedido

- **Para qué:** guardar el PDF de la push order (u otro documento del cliente) como evidencia del pedido.
- **Flujo:** al crear o editar un pedido se adjuntan hasta N archivos PDF o imágenes; se ven y descargan desde la ficha con el mismo permiso de lectura del pedido; no se borran una vez liberado el pedido.
- **Listo cuando:** el adjunto respeta empresa, almacén y alcance, y cuenta en el cupo de almacenamiento.
- **Tamaño:** chico, **15 a 25 h**.
- **Fuera de alcance:** que una IA lea el PDF y llene el pedido. Es un paso propio, con decisión de privacidad (el PDF saldría a un servicio externo).

### WMS-116. Solicitudes de producción que se aceptan solas

- **Para qué:** que el pedido genere la orden de producción y la libere sin que un encargado acepte cada solicitud.
- **Flujo:** ajuste por empresa (apagado por omisión): las solicitudes ligadas a un pedido se aceptan solas a nombre de quien liberó el pedido o de una persona elegida. Si falta material, sigue la regla de liberar con faltante (`production.release.short`).
- **Listo cuando:** con el ajuste encendido, liberar un pedido deja la orden de producción liberada y sus tareas de surtido a producción creadas.
- **Tamaño:** chico, **20 a 40 h**.

### WMS-117. Subensambles: órdenes en cadena y recetas grandes

- **Para qué:** fabricar un producto de varios niveles (crate → paredes, base, tapa → kits) sin crear cada orden a mano.
- **Flujo:** al crear la orden del producto final, el sistema calcula qué subensambles faltan (con su receta vigente y lo que hay libre) y crea sus órdenes, ligadas a la orden padre; la orden padre no consume un subensamble hasta que su orden lo entrega. Vista de la cadena completa.
- **Decisión técnica:** hoy una receta admite **100 materiales**. Si un crate necesita 2,000 números de parte en una sola receta, hay que subir el tope y medir el rendimiento de liberar y reportar órdenes grandes; si se arma por subensambles, no.
- **Listo cuando:** una orden de crate crea las de sus subensambles, el avance se ve por nivel y cancelar la padre pregunta qué hacer con las hijas.
- **Tamaño:** mediano a grande, **160 a 260 h**.

### WMS-118. Carga al camión con escaneo pieza por pieza

- **Para qué:** que nada suba al camión sin escanearse, y que se sepa qué subió en cada camión.
- **Flujo:** ajuste por empresa: el embarque pide un paso «Carga» donde se escanea cada serie o bulto; la salida no se confirma hasta que lo escaneado cuadra con lo del embarque; lo que falta o sobra se dice en pantalla. Registro de quién cargó, cuándo y en qué unidad.
- **Listo cuando:** con el ajuste encendido, no se puede despachar un embarque con piezas sin escanear.
- **Tamaño:** chico a mediano, **60 a 100 h**.

### WMS-119. Compra automática con autorización

- **Para qué:** que lo que baja del mínimo se pida solo al proveedor de siempre, y que Compras solo autorice.
- **Flujo:** ronda (por ejemplo, cada mañana) que, con un ajuste encendido, arma los borradores de orden por proveedor con las sugerencias que ya existen; cada borrador pide autorización (tipo de aprobación nuevo para órdenes de compra, con umbral de monto opcional); quien autoriza ve la orden y el mensaje que se enviará, puede corregirlo, y al autorizar se envía sola al proveedor por correo.
- **Listo cuando:** sin intervención, un material bajo mínimo termina en una orden por autorizar; autorizada, sale por correo; rechazada, no se vuelve a generar hasta el día siguiente.
- **Tamaño:** mediano, **100 a 160 h**.

### WMS-120. Módulo de Analítica

- **Para qué:** el tablero del dueño.
- **Qué incluye:**
  - Gráficas por día, semana, mes y año (hoy son tablas y máximo 92 días).
  - Actualización automática en pantalla.
  - Vista de **atascos**: tareas, etapas y órdenes detenidas más de cierto tiempo, por persona y área.
  - **Pérdidas en dinero** por causa, área, producto y persona: merma, rechazos, desechos, reprocesos y restauraciones.
  - Rendimiento por persona y área comparado con periodos anteriores.
  - Historial de quién movió qué.
- **Regla:** respeta permisos, alcance y costos como los indicadores actuales, y solo muestra lo de los módulos contratados.
- **Depende de:** MOD-E/Analítica como módulo propio (`AUDITORIA_MODULARIDAD.md`).
- **Tamaño:** grande, **250 a 400 h**.

### Resumen

| Paso | Qué | Horas (*supuesto*) |
| --- | --- | --- |
| WMS-114 | Límite de restauraciones | 30 a 50 |
| WMS-115 | Adjuntar documentos al pedido | 15 a 25 |
| WMS-116 | Solicitudes de producción automáticas | 20 a 40 |
| WMS-117 | Subensambles en cadena y recetas grandes | 160 a 260 |
| WMS-118 | Carga al camión con escaneo | 60 a 100 |
| WMS-119 | Compra automática con autorización | 100 a 160 |
| WMS-120 | Analítica | 250 a 400 |
| **Total** | | **635 a 1,035** |

## 4. Cómo cobrar los pasos nuevos

Como cada paso queda en el producto y se vende después a otros, no tiene que pagarlo completo el primer cliente. Tres formas:

| Forma | Cómo | Cuándo conviene |
| --- | --- | --- |
| **Desarrollo completo** | Horas × tarifa | Función que solo le sirve a él |
| **Costo compartido** | 50 % de horas × tarifa, y el resto lo recuperas con otros clientes | Función general que vas a vender a otros (todas las de esta lista) |
| **Incluido en la licencia** | Sin cobro de desarrollo, pero licencia más alta o contrato mínimo de 12 a 24 meses | Para cerrar la venta |

Ejemplo con la tarifa de `MODELO_DE_COBRO.md` (1,035 por hora, *supuesto*) y costo compartido al 50 %:

| | Horas bajas | Horas altas |
| --- | --- | --- |
| Total de horas | 635 | 1,035 |
| Al 100 % | 657,225 | 1,071,225 |
| **Al 50 % (costo compartido)** | **~330,000** | **~535,000** |

Primer año aproximado para este cliente (*supuesto*):

| Concepto | Monto |
| --- | --- |
| Diagnóstico pagado (se descuenta si contrata) | 30,000 a 60,000 |
| Implementación Avanzada | ~380,000 |
| Desarrollo de los pasos nuevos (costo compartido) | 330,000 a 535,000 |
| Licencia 12 meses a 30,000 a 45,000 | 360,000 a 540,000 |
| **Total del primer año** | **~1.1 a 1.5 millones** |
| Años siguientes | Solo licencia: 360,000 a 540,000 |

Contra SAP Business One a 1.5 millones **cada año**, el primer año queda igual o menos y los siguientes, a un tercio.

Cobro sugerido de cada desarrollo: 50 % al aprobar el paso y 50 % al entregarlo en su servidor.

## 5. Preguntas para la entrevista formal

1. ¿Los 2,000 números de parte son de **un crate** o de todo el catálogo? ¿Cuántos niveles de subensamble?
2. ¿Cada crate lleva **número de serie** o etiqueta propia?
3. ¿El límite de restauraciones es igual para todos o cambia por modelo o por cliente?
4. ¿Cuántas personas por área, cuántos turnos, cuántos almacenes o naves?
5. ¿Cuántas push orders por semana y cuántas líneas trae cada una?
6. ¿Quiénes son sus proveedores de siempre y cómo les piden hoy?
7. ¿Qué preguntas exactas quiere responder el dueño en el tablero?
8. ¿Usan otro sistema (contabilidad, facturación) con el que haya que conectarse?
9. ¿Qué equipo tienen: lectores, teléfonos Android, impresoras de etiquetas, internet en piso?

## 6. Reglas al abrir cualquiera de estos pasos

- Cada paso escribe su ADR con el flujo antes de programar, en su propia rama, con revisor independiente si toca existencias, permisos o compras.
- Todo con ajuste por empresa y apagado por omisión: una empresa que no lo contrata no ve nada nuevo.
- Solo se abre con aprobación del fundador y, si es para este cliente, con el contrato firmado.
