# ADR 0107 — Orden de reproceso

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-29B (Fase 3, producción) ·
Usa ADR 0012 (movimientos y saldos), 0031 (costo promedio), 0033 (estado y
lote del saldo), 0038 (alcance), 0041 (series), 0068 (retención genérica),
0072 (estado «En restauración»), 0073 (órdenes de producción), 0074 (orden de
candados), 0077 (almacén archivado), 0087 (reporte de producción), 0091
(verificación de Calidad) y 0093 (cierre de la orden) · Flujo:
`docs/flujos/PRODUCCION_CALIDAD.md`, R1, R2 y secciones 5.10 y 7

## Contexto

El fundador decidió (R1, 2026-11-15, «si, ambas») dos caminos para lo que se
repara, reacondiciona o reempaca: el estado «En restauración» para cualquier
empresa (WMS-75, ya hecho) y, **para quien tiene Producción**, una orden de
reproceso que consume lo que se restaura (desde «En restauración», dañado o
rechazado) y los repuestos, y produce el mismo producto. El flujo (5.10 y 7)
pide que la orden «registre repuestos y su costo», que «use el reporte de
producción» y que «el valor de los repuestos se sume al de lo restaurado,
como en cualquier reporte de producción».

Sin este paso, quien restaura con repuestos los saca como gasto (salida con
motivo) y la pieza vuelve a disponible al costo promedio, sin rastro de qué
se le puso.

## Decisión: una orden de producción de tipo «reproceso», sin modelo aparte

No hay documento nuevo. Una orden de reproceso es una **orden de producción**
(`production_order`, `OP-0001`, mismo número, estados, permisos, área,
personas, proceso, reporte, verificación, acomodo y cierre) con
`kind = REWORK` (`PRODUCTION` por omisión, no cambia: disparador). Lo que la
distingue:

- **No tiene receta** (`recipeVersionId` vacío; `CHECK`: una orden de
  producción siempre tiene versión de receta y una de reproceso nunca). Su
  «receta implícita» la escribe quien la crea:
  - **Lo que se restaura** (línea 1): el mismo producto de la orden, la
    misma cantidad, y **de dónde sale**: una ubicación, un estado
    (`REPAIR`, `DAMAGED` o `REJECTED`; `CHECK`) y un lote si el producto es
    por lote (`production_order_line.sourceStatus`, `sourceLocationId`,
    `sourceLotId`; las tres vacías en las demás líneas). Si el producto es
    por serie, las series que se restauran (`production_order_line_unit`,
    nueva, solo cambia en borrador: disparadores).
  - **Repuestos** (opcionales, hasta 20): productos distintos del que se
    restaura, con la cantidad para toda la orden. Son materiales normales:
    salen de lo **disponible**, se apartan al liberar y se surten al área
    como cualquier material (`production.materials.mode`).
  - **Lo que sale**: el mismo producto, la cantidad de la orden, con todo el
    costo (`costShare` 100).
- La base de la receta implícita es la cantidad de la orden: cada línea
  guarda en `recipeQuantity` su cantidad para la orden y el reporte escala
  con la misma regla de WMS-29 (`consumeNow`, `produceNow`, una sola
  división): cada pieza restaurada consume una pieza de lo que se restaura y
  la parte proporcional de los repuestos, redondeada hacia arriba al paso del
  repuesto, acumulada sin residuos.

Se descartó un documento propio («orden de restauración»): duplicaría
estados, reporte, reversa, proceso, verificación, acomodo, cierre, alcance,
búsqueda y rastreo, que ya existen y ya pasaron por revisor.

## Flujo operativo

1. **Crear** («Nueva orden de reproceso», `production.order.create`: titular,
   Administración y Encargado de producción). Se elige de una lista de lo que
   hay en «En restauración», dañado o rechazado **en el almacén activo y
   dentro del alcance** de quien crea (producto, ubicación, estado, lote y lo
   que no está retenido), la cantidad (regla del producto), las series si
   las lleva, el área de producción, los repuestos, el día, la prioridad, las
   notas y las personas. Queda en borrador sin apartar ni retener nada. El
   borrador se edita entero con el mismo formulario; «Guardar» vuelve a
   validar todo.
2. **Liberar** (`production.order.release`, la acción de siempre): bajo los
   candados de sus productos y de la orden, **retiene** lo que se restaura
   con `holdStock` (fuente `production_order_line`, el id de la línea, texto
   `OP-0001`, con sus series), y aparta los repuestos con la regla de
   siempre (`pickSources`, `production.release.short`, tareas «Surtir a
   producción» si la empresa las usa). Si lo que se restaura ya no alcanza
   (se movió, se decidió o lo retiene otro documento) **no se libera** y lo
   dice; los repuestos sí pueden liberarse «con lo que hay» como en
   cualquier orden. Mientras está retenido, «Cambiar estado», Desechar, la
   devolución al proveedor, la reversa, la verificación y otra orden de
   reproceso no lo toman (`heldStock`, ADR 0068). La ubicación de lo que se
   restaura debe seguir en el almacén de la orden y en el alcance de quien
   libera.
3. **Reportar** (`/produccion/[id]/reportar`, el reporte de WMS-29):
   «Restauré N». Lo que se restaura **sale de su retención** (su ubicación,
   estado y lote; con serie, las series escaneadas deben ser de las
   retenidas), los repuestos salen como cualquier material y lo restaurado
   **entra en «En inspección» en el área**, como todo lo producido, con su
   lote del reporte si el producto es por lote y con las mismas series si es
   por serie (una serie que salió vuelve como la misma unidad,
   `serialsForEntry`). Un solo movimiento `PRODUCTION`. **No hay piezas
   malas en un reproceso**: lo que no se pudo restaurar se queda donde
   estaba, retenido mientras la orden siga abierta; al cerrarla (con
   faltante) o cancelarla se suelta y se decide con «Cambiar estado» y
   Desechar.
4. **Verificar** (WMS-30B, sin cambios): con Calidad, el Inspector; sin
   Calidad, quien tiene `production.output.verify`. Lo aprobado queda
   disponible y, con acomodo por tareas, sale del área con su tarea (WMS-31).
5. **Revertir un reporte** (`production.report.reverse`, WMS-29): regresa lo
   que se restaura a su ubicación, estado, lote y series y **lo vuelve a
   retener** para la orden; los repuestos vuelven a disponible y apartados
   para la orden, como siempre. Mismas condiciones de WMS-29: todo lo
   producido intacto en inspección en el área.
6. **Cerrar** (WMS-31, sin cambios en reglas): con faltante pide motivo;
   suelta lo apartado **y lo retenido** de la orden. **Cancelar** (borrador o
   liberada) también suelta la retención.
7. **Merma de material** (WMS-29): solo de los repuestos. Lo que se restaura
   no se merma desde la orden: se cierra con faltante y se decide con
   «Cambiar estado» y Desechar.

## Decisión: lo restaurado entra en inspección, no disponible

El flujo dice «produce disponible» y R2 deja que cada empresa elija con
`inventory.repair.release` si lo restaurado con «Cambiar estado» vuelve
directo (`direct`) o pasa por inspección. **La orden de reproceso siempre
deja lo restaurado en «En inspección» en el área** y lo vuelve disponible la
verificación de lo producido (WMS-30B), por tres razones: lo producido nunca
queda disponible sin verificar (PC-5, ADR 0087); así funcionan sin cambios la
reversa, la verificación con sus pérdidas, el acomodo desde el área, la
etapa «Se guardó» del lote y la conciliación del cierre; y sin Calidad la
verificación es un solo paso del Encargado o del jefe de almacén. El ajuste
`inventory.repair.release` sigue valiendo para «Cambiar estado» y no lo lee
la orden. **El fundador puede cambiarlo**: que con `direct` lo restaurado
entre disponible exigiría reglas propias de reversa (lo disponible puede
apartarse para pedidos), acomodo y «Se guardó».

## Costo

Lo que se restaura sale al costo promedio del producto (el valor cubre todos
los estados, ADR 0033) y los repuestos a su costo promedio; lo restaurado
entra con la suma de los dos (ADR 0087, sección «Costo», sin cambios). Como
sale y entra el mismo producto, cuando el producto tiene costo **su valor
sube exactamente lo que valen los repuestos** («su valor se suma al de lo
restaurado»); sin repuestos el valor no cambia. **Si el producto que se
restaura no tiene costo conocido** y ningún repuesto lo tiene, lo restaurado
entra sin costo y toma el promedio vigente (ADR 0031); si solo los repuestos
tienen costo, lo restaurado entra con el valor de los repuestos (WMS-92) y
ese valor se reparte en el promedio de todas las piezas del producto. Un repuesto sin costo sale sin costo y no
agrega nada (WMS-92). Costos solo para `inventory.cost.read`.

## Candados

Los de WMS-28, WMS-29 y WMS-31 sin cambios; lo nuevo cabe en ellos:

- **Crear y guardar el borrador**: almacén compartido (`shareFacility`) →
  orden; no bloquea productos ni ubicaciones (como cualquier borrador).
- **Liberar**: todos los productos de la orden (lo que se restaura es un
  producto de la orden) → orden → (núcleo de liberar) → progreso; la
  retención se escribe bajo el candado del producto, que es lo que impide
  retener dos veces lo mismo (ADR 0068). No toma ubicaciones.
- **Reportar**: todos los productos de la orden en una sola `lockRows` →
  orden → ubicaciones (la de lo que se restaura, las de los repuestos y el
  área, en una sola llamada) → capacidad → numeración → progreso → archivos.
  Soltar la parte de la retención va antes de escribir el movimiento, dentro
  de la misma transacción.
- **Revertir**: productos de la orden → orden → ubicaciones → progreso; la
  retención se vuelve a escribir después de los saldos.
- **Cancelar y cerrar**: productos → orden → tareas → progreso; soltar la
  retención no toma candados nuevos.

## Permisos, alcance, módulo

- Sin permisos nuevos: crear, guardar y asignar `production.order.create`;
  liberar `production.order.release`; cancelar `production.order.cancel`;
  reportar `production.report.create`; revertir `production.report.reverse`;
  cerrar `production.order.close`. **No pide además permisos de
  Inventario** (como WMS-30B): el Encargado decide qué se restaura. El
  fundador puede pedir, por ejemplo, `inventory.status.change`.
- Alcance: la ubicación de lo que se restaura debe estar en el alcance de
  quien crea, guarda, libera y reporta; una orden existe solo para quien
  alcanza su área (como hoy). Una ubicación fuera del alcance nunca se
  nombra.
- Módulo Producción obligatorio (todos los servicios empiezan con
  `assertModulePermission`); sin él, Inventario sigue con «En restauración» y
  «Cambiar estado».
- Una sesión de PIN conserva lo mismo que con cualquier orden.

## Datos

Migración `20261201200000_wms29b_rework_orders` (de expansión):

- Enum `ProductionOrderKind` y `production_order.kind` (`PRODUCTION` por
  omisión), inmutable por disparador.
- `production_order.recipeVersionId` admite vacío, con el `CHECK`
  `production_order_kind_recipe`. **Salvedad**: una vez escrita una orden de
  reproceso, el código anterior no la espera (lee la receta de toda orden) y
  su ficha fallaría; volver a una versión anterior exige no haber creado
  órdenes de reproceso.
- `production_order_line.sourceStatus`, `sourceLocationId` y `sourceLotId`,
  con `CHECK` (las tres juntas, estado en `REPAIR`, `DAMAGED` o `REJECTED`, y
  el lote solo con ubicación).
- Tabla `production_order_line_unit` (de empresa, en `TENANT_MODELS`): las
  series de lo que se restaura; solo cambia mientras la orden es borrador.

Migración `20261201200100_wms29b_rework_production_rule`: el disparador
`stock_movement_line_production_rule` admite salidas desde `REPAIR`,
`DAMAGED` o `REJECTED` en un movimiento `PRODUCTION` (lo que entra sigue
siendo solo en inspección).

Migración `20261201200200_wms29b_rework_line_rule` (revisión
independiente): disparador `production_order_line_rework_source`, que
rechaza una línea con `sourceStatus` en una orden que no es de reproceso.
Lee la fila de `production_order`, igual que el disparador de borrador que
ya existía en la misma tabla: todo servicio que escribe líneas ya tiene esa
orden bloqueada (o recién creada en su transacción), así que no agrega un
candado fuera del orden global (regla de WMS-82).

## Decisiones que el fundador puede cambiar

1. Lo restaurado entra en inspección y lo libera la verificación, aunque la
   empresa tenga `inventory.repair.release = direct`.
2. Una orden de reproceso restaura **un** producto desde **una** ubicación,
   estado y lote; varias ubicaciones son varias órdenes.
3. Sin piezas malas: lo que no se restaura se queda retenido hasta cerrar o
   cancelar, y se decide después con «Cambiar estado» y Desechar.
4. Crear y liberar no piden permisos de Inventario.
5. Lo que se restaura se consume donde está (no se surte al área); solo los
   repuestos siguen `production.materials.mode`.
6. Lo que se restaura no se merma desde la orden.
7. Hasta 20 repuestos por orden.
8. Lo restaurado de un producto por lote entra en un **lote nuevo** del
   reporte (como todo lo producido), no en su lote de origen. Su caducidad
   se escribe al reportar; el formulario propone por omisión la del lote de
   origen y quien reporta puede cambiarla.

## Pendiente

- Enlace «Restaurar con una orden» desde «En restauración» y desde la ficha
  del producto.
- Reproceso desde la API y webhook.
- `verify:ui` y `verify:a11y` de las pantallas nuevas y revisión en
  navegador.
- Reproceso de una tarima entera.
