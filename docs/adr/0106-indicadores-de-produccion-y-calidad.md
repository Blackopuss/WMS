# ADR 0106 — Indicadores de producción y calidad

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-33 · Completa WMS-27 a
WMS-31 y WMS-79 (producción y calidad), reutiliza las reglas de periodo de
WMS-32 (ADR 0082) y la comparación de WMS-34 (ADR 0085) · Alcance por
almacén y zona: ADR 0038

## Contexto

El plan v3 (Fase 4) deja WMS-33: indicadores de producción y calidad, con
las mismas reglas de periodo, alcance y costos que los indicadores de
almacén. La propuesta de flujo (`docs/flujos/PRODUCCION_CALIDAD.md`, sección
14) los dejó fuera de la primera versión de producción. Ya existen todos los
datos: órdenes con sus fechas (liberada, iniciada, cerrada, cancelada),
reportes con buenas y malas, materiales consumidos por línea de la orden,
merma de material, verificaciones decididas con sus renglones (destino o
causa del faltante) y defectos.

Es **solo lectura**: no escribe nada, no hay tablas de resumen ni
migraciones; todo se deriva en la consulta, como WMS-32.

## Flujo operativo

1. **Quién:** quien dirige producción o calidad. Producción: titular,
   Administración, Encargado de producción, Gerencia y Consulta. Calidad:
   titular, Administración, Inspector de calidad, Gerencia y Consulta (la
   regla del catálogo dice que Consulta y Gerencia leen todo lo de los dos
   módulos). El Operario no los ve; Almacén y Supervisor de almacén tampoco
   (ven los de almacén).
2. **Dónde:** sin sección nueva en el menú (KISS). Producción ›
   «Indicadores de producción» (`/produccion/indicadores`, enlace con ese
   nombre en la fila bajo el título de Producción) y Calidad › «Indicadores de calidad»
   (`/calidad/indicadores`, enlace en Producción y en «Verificaciones»).
   Cada pantalla enlaza a la otra si la persona la puede ver.
3. **Qué hace:** elige periodo (7, 30 o 90 días, este mes, mes anterior o
   fechas a mano, máximo 92 días) y almacén (si alcanza más de uno). Todo el
   estado va en la dirección (`?periodo=`, `?desde=`, `?hasta=`,
   `?almacen=`), con `Form` GET; no hay Server Actions.
4. **Qué ve:** las cifras principales con el periodo anterior al lado, y
   tablas por producto, material, área, origen y defecto.

## Periodo, lugar y permisos

- **Periodo:** exactamente el de WMS-32: días del calendario de la empresa
  (`resolvePeriod`, `windowOf`), `[desde, día siguiente al último)`. El
  periodo anterior es `previousPeriod` (ADR 0085: «Este mes» se compara con
  los mismos días del mes anterior) y los cambios se escriben con
  `countChange`, `shareChange` y `timeChange` (palabras, nunca un signo al
  principio). Medianas y percentil 90 con `timeFigures`; porcentajes con
  `shareOf`. Todo viene de las reglas puras de Inventario, exportadas por
  su `index.ts`; no se duplican.
- **Almacén:** uno por vista. El activo, o `?almacen=` si está activo y en
  el alcance; uno fuera del alcance se ignora. No hay cifra de toda la
  empresa.
- **Lugar de producción:** las órdenes del almacén cuya **área** está en el
  alcance de la persona (`locationScopeWhere`, la misma condición que la
  lista de órdenes). Reportes, merma y consumo cuentan por la orden a la que
  pertenecen. Un área fuera del alcance nunca se nombra ni se cuenta.
- **Lugar de calidad:** las verificaciones del almacén cuya **ubicación**
  (la casilla verificada) está en el alcance (la misma condición que
  `listInspections`).
- **Permisos nuevos, de lectura:** `production.kpi.read` (módulo
  Producción) y `quality.kpi.read` (módulo Calidad). Terminan en `.read`:
  siguen con el plan vencido o el módulo quitado en solo lectura (MOD-11) y
  se conservan en una sesión de PIN (no hay cifras por persona). Sin el
  módulo, nada: el servicio llama `assertModulePermission` y la pantalla
  muestra «módulo no contratado».
- **Costos:** el valor de lo producido y de la merma solo existe en la
  respuesta para quien tiene `inventory.cost.read`; para los demás el campo
  no está (no se deja vacío).

## Indicadores de producción

Todo lo de esta sección es del lugar de producción y del periodo.

1. **Órdenes cerradas:** órdenes `CLOSED` con `closedAt` en el periodo.
   - **Completas:** las buenas de sus reportes no revertidos (en cualquier
     fecha) son al menos la cantidad de la orden.
   - **A tiempo:** de las que tienen día de entrega (`dueOn`), las que se
     cerraron en ese día del calendario de la empresa o antes (la misma
     regla `shippedOnTime` de los pedidos). Sin día de entrega no cuentan.
   - **Completas y a tiempo**, y el porcentaje de cada una sobre las
     cerradas (a tiempo, sobre las que tienen día de entrega).
   - Tope de 2,000 órdenes leídas (las más recientes por cierre);
     `truncated` si hubo más.
2. **Órdenes canceladas:** `CANCELLED` con `cancelledAt` en el periodo.
3. **Tiempo de liberación a cierre:** de `releasedAt` a `closedAt` de las
   órdenes cerradas leídas; mediana y percentil 90. **Tiempo de liberación
   al primer reporte:** de `releasedAt` a `startedAt` (el primer reporte la
   pasa a «En proceso») de las mismas órdenes.
4. **Producción reportada:** reportes con `createdAt` en el periodo y **no
   revertidos** (un reporte revertido no cuenta, se haya revertido cuando
   sea: la reversa deshace el reporte). Por producto de la orden: reportes,
   buenas, malas (en la unidad del producto; nunca se suman unidades de
   productos distintos) y **rendimiento** = buenas ÷ (buenas + malas), una
   decimal. Las 20 filas con más reportes. Tope de 5,000 órdenes agrupadas;
   `truncated` si hubo más.
5. **Costo de lo producido** (solo con costos): de esos reportes, las
   líneas de salida (`OUTPUT`) al costo con que entraron (`unitCost` de su
   línea de movimiento × cantidad). Total del periodo (incluye
   subproductos) y, por producto, el valor de lo que entró de ese producto y
   el costo por unidad buena (valor ÷ buenas). Una línea sin costo cuenta
   cero y la fila dice «sin costo». Tope de 10,000 líneas; `truncated`.
6. **Merma de material:** registros de `production_scrap` con `createdAt`
   en el periodo. Por material: registros, cantidad mermada, lo consumido de
   ese material en los reportes del periodo (líneas `INPUT` de reportes no
   revertidos) y **porcentaje de merma** = merma ÷ (consumido + merma). Con
   costos, el valor de la merma al costo con que salió (`unitCost` de las
   líneas de su movimiento `DISPOSAL`). Las 20 filas con más merma
   registrada.
7. **Material real contra receta:** de las órdenes cerradas en el periodo
   (las mismas del punto 1), por material: lo que la receta pide para las
   buenas (`cantidad del material en la receta (recipeQuantity de la línea)
   × buenas ÷ para cuánto es la receta (baseQuantity de la versión de la
   orden)`, exacto, sin redondear al paso; la cantidad de la línea de la
   orden ya viene redondeada al paso y no se usa), lo usado de verdad (consumido en
   reportes no revertidos + merma de esa línea) y **rendimiento de
   material** = receta para las buenas ÷ usado, una decimal (100 % = se usó
   exactamente lo de la receta; menos de 100 %, se usó de más). Como el
   reporte consume siempre la receta de buenas y malas redondeada al paso,
   lo que baja el rendimiento son las piezas malas, la merma y el redondeo
   (receta de 1 por cada 3, orden de 10, 5 buenas y 5 malas: la receta pide
   1.667 para las buenas, se consumen 4, rendimiento 41.7 %). Se ordena
   por lo usado, con decimales exactos. Una línea de salida sin costo
   marca la fila «Algo entró sin costo»; un reporte solo de malas no. Las 20 filas con más usado.
8. **Por área:** áreas del alcance con órdenes cerradas, reportes o merma
   en el periodo: órdenes cerradas, reportes, registros de merma y mediana
   de liberación a cierre. Solo conteos: no se suman cantidades de
   productos distintos.

Cifras principales (con el periodo anterior): órdenes cerradas, completas
(%), a tiempo (%), completas y a tiempo (%), canceladas, reportes, registros
de merma y mediana de liberación a cierre.

## Indicadores de calidad

Todo lo de esta sección es del lugar de calidad; el periodo es el día en
que se **decidió** la verificación (`decidedAt`). Las canceladas no
cuentan.

1. **Verificaciones decididas:** `DECIDED` con `decidedAt` en el periodo,
   por origen (producido, recibido, devuelto por un cliente, otro).
2. **Aprobadas a la primera (primera pasada):** decididas sin ningún
   renglón distinto de «aprobado» (ni rechazado, dañado, cuarentena o
   restauración, ni faltante). Porcentaje sobre las decididas, total y por
   origen. Una verificación «Otro» de lo que vuelve de restauración cuenta
   como una verificación más.
3. **Con defectos:** decididas con al menos un defecto registrado. **Por
   defecto:** cuántas verificaciones lo registraron (no se suman cantidades
   de productos distintos). Las 20 filas con más verificaciones; el nombre
   del defecto aunque esté archivado.
4. **Por producto:** verificaciones decididas, lo esperado, lo aprobado
   (renglones aprobados), lo no aprobado (rechazado, dañado, cuarentena,
   restauración y faltantes) y el porcentaje aprobado, en la unidad del
   producto. Las 20 filas con más verificaciones. Tope de 10,000 renglones
   leídos; `truncated`.
5. **Tiempo de verificación:** de que se inició (`createdAt`) a que se
   decidió; mediana y percentil 90. Para lo producido, además, **desde que
   se reportó**: del `createdAt` del reporte a la decisión. Tope de 10,000
   verificaciones; `truncated`.
6. **Abiertas ahora:** verificaciones `OPEN` del lugar (no dependen del
   periodo) y desde cuándo espera la más antigua.

Cifras principales (con el periodo anterior): decididas, aprobadas a la
primera (%), con defectos y mediana de inicio a decisión.

## Costo en consultas

Un número fijo de consultas por carga, que no crece con las filas: los
nombres de productos, áreas y defectos se leen de una vez por ids. La
prueba cuenta las sentencias de su propio adaptador (nunca `SHOW GLOBAL
STATUS`) y fija un tope.

## Lo que no se hizo y por qué

- **Exportación:** no encaja en `buildExport` sin tocar Inventario:
  `EXPORT_KINDS` y la ruta de exportaciones viven en Inventario, que no
  importa Producción ni Calidad. Queda como paso propio (un archivo por
  módulo, con su permiso de exportar).
- **Tiempos por etapa de proceso** (motor de procesos, ADR 0069): requieren
  leer `process_step` por documento; quedan para un paso propio.
- **Componentes compartidos con Inventario:** las pantallas de producción y
  calidad usan `src/components/kpi-blocks.tsx`; la pantalla de Indicadores
  de almacén conserva sus propios bloques (`dashboard.tsx` y los de su
  `page.tsx`) para no chocar con WMS-91, que la optimiza a la vez. Pasarla
  a `kpi-blocks` queda como pendiente chico.
- Filtros por producto o persona, rendimiento por persona, gráficas,
  costo de mano de obra (fuera de la primera versión, D1).
- **Órdenes de reproceso (WMS-29B, ADR 0107):** llegaron después de este
  paso. Cuentan como cualquier orden en órdenes cerradas, a tiempo,
  canceladas, reportes y lo producido, porque no se filtra por `kind`; no
  tienen receta, así que «Material contra receta» las salta. Separarlas en
  sus propias cifras queda como pendiente (decisión del fundador).

## Decisiones que el fundador puede cambiar

1. Quién ve cada pantalla (Encargado solo producción e Inspector solo
   calidad; Consulta ve los dos porque así lo dice la regla de los módulos).
2. Que un reporte revertido no cuente nunca, aunque se haya revertido
   después del periodo.
3. «A tiempo» por día de cierre contra día de entrega, sin tolerancia.
4. «Aprobada a la primera» por verificación (no por lote): una pieza que
   vuelve de restauración y pasa es otra verificación aprobada.
5. Rendimiento de material contra la receta exacta, sin redondear al paso.
6. Sin exportación en este paso.

## Pruebas

`tests/production/indicators.int.test.ts` y
`tests/quality/indicators.int.test.ts`: escenarios con resultado conocido
(órdenes completas y a tiempo, rendimiento, merma, primera pasada,
defectos, tiempos), periodo anterior, alcance por zona (un área fuera no se
cuenta ni se nombra), permisos por rol, módulos apagados, costos y tope de
consultas.
