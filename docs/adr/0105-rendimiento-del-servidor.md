# ADR 0105 — Rendimiento del servidor en Indicadores, Inicio e Inventario

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-91 · Completa ADR 0082
(indicadores), ADR 0085 (tableros por rol), ADR 0080 (rendimiento en
teléfono) y PIL-06 (prueba de carga)

## Contexto

Con 10,000 productos, WMS-32 y WMS-34 dejaron Indicadores en unos 587 ms con
una persona y 902 ms con 20, Inicio en 845 ms y «Por almacén» en 1,049 ms con
20; la meta del proyecto (PIL-06) es p95 < 500 ms con 20 personas en los
modos `solo` y `real` de `npm run load:test`. WMS-86 (ADR 0080) dejó dicho
que en Inicio e Inventario el contenido llegaba unos 300 ms después del marco
por sus consultas. El servidor real es de 2 vCPU y 4 GB con MySQL en la
misma máquina.

Este paso **no cambia qué cuenta ningún indicador** (ADR 0082 y 0085 siguen
siendo la definición), no agrega tablas de resumen ni cifras guardadas, y no
toca permisos, alcance, candados ni lo que se escribe.

## Flujo de trabajo

1. Medir antes con `npm run load:test` (app compilada contra `wms_test`,
   10,000 productos, 20 personas) y con el tiempo de cada consulta (eventos
   de consulta de Prisma) y `EXPLAIN ANALYZE` de las lentas.
2. Bajar el costo sin cambiar resultados: índices de expansión, consultas
   que no lean filas que no se muestran, lecturas independientes en
   paralelo.
3. Medir después con el mismo script, los mismos datos y las estadísticas de
   la base al día (`ANALYZE TABLE` antes de cada medición, para que el
   «antes» no salga peor por estadísticas viejas).

## Lo que se encontró

Perfil con una persona y 10,000 productos (≈12,500 líneas de movimiento,
todas dentro del periodo, en una sola ubicación):

- **Indicadores, ≈700 ms de servicio.** La consulta de «sin movimiento»
  mandaba los 10,000 ids de productos con existencias en un `IN (…)` para
  saber cuáles se movieron en los últimos N días: ≈430 ms ella sola, y
  además corría después de todas las demás (no en paralelo). Le seguían el
  conteo de movimientos por persona (`EXISTS` por movimiento, ≈80–160 ms) y
  el agrupado de saldos con existencias (≈60 ms).
- **Inicio, ≈320–360 ms.** Quince lecturas independientes (resumen del día,
  trabajo abierto, conteos de avisos…) se esperaban **una tras otra**. El
  resumen del día contaba los movimientos del día dos veces con la misma
  condición (por tipo y por autor), cada una ≈80–100 ms.
- **Inventario, ≈250–290 ms.** Ocho conteos de avisos (valor, existencias
  bajas, sin acomodar, por inspeccionar, en restauración, tarimas,
  reposición, por caducar) se esperaban uno tras otro después de la lista.
  «Por inspeccionar» y «En restauración» recorrían todos los saldos de la
  empresa (10,500) para contar los de un estado: ≈40–50 ms cada uno aunque
  no hubiera ninguno.
- **Las consultas por periodo leían toda la historia.** El filtro
  `location: { facilityId }` de Prisma se vuelve un `LEFT JOIN` con
  igualdad de tuplas, y MySQL recorre todas las líneas de movimiento de la
  empresa por `(organizationId, id)` y filtra la fecha después: un periodo
  sin ninguna línea leía igual las 12,500 (30 ms). En una empresa con un año
  de historia eso crece con la historia, no con el periodo; también le pasa
  al periodo anterior de la comparación (WMS-34).

## Decisión

1. **«Sin movimiento» sin la lista `IN`.** Se agrupan por producto las
   líneas de los últimos N días en el lugar (almacén y zonas, el mismo
   `place` de siempre, y el producto si se filtró) y se restan en memoria de
   los productos con existencias. Es el mismo conjunto: «con existencias y
   sin ninguna línea en el lugar desde el día de corte». La consulta ya no
   depende de la anterior y corre en el mismo `Promise.all` que las demás.
   Devuelve como mucho un id por producto del catálogo (lo acota el plan); el
   tope de 20,000 productos con existencias (`KPI_IDLE_SCAN_MAX`) sigue
   igual. Cuando no hay existencias se hace igual (una consulta más en ese
   caso; los topes de consultas de las pruebas no cambian).
   **Ya no se limita a los productos con existencias:** agrupa todas las
   líneas del lugar en la ventana (de 30 a 180 días, `inventory.kpi.idle_days`),
   así que su costo crece con las líneas de la ventana, no con la historia.
   Se comprobó con `EXPLAIN ANALYZE` sobre una copia de la tabla (mismos
   índices, sin disparadores) con 365,000 líneas repartidas en un año, 80
   ubicaciones y dos almacenes: MySQL usa `(organizationId, locationId,
   createdAt)` y lee solo las líneas de la ventana (45,004 de 365,000 con
   90 días y 40 ubicaciones en el almacén; ≈350–550 ms en caliente). Con las
   80 ubicaciones en un mismo almacén y 90 días (90,000 líneas en la
   ventana) tarda ≈1.6 s: un almacén con ese volumen no llega a la meta en
   Indicadores y lo que manda es el volumen de la ventana (la versión
   anterior leía las mismas líneas de los productos con existencias, más la
   lista `IN`). Ahí no se usa el índice nuevo `(organizationId, createdAt)`:
   MySQL lo elige solo cuando el lugar tiene pocas ubicaciones y el periodo
   es angosto (punto 5).
2. **Resumen del día con un solo agrupado de movimientos** por tipo y autor
   (antes dos): los documentos de entradas, salidas y recepciones son la
   suma por tipo y los movimientos de cada persona la suma por autor, de las
   mismas filas con la misma condición. Una consulta menos.
3. **Inicio lee todo a la vez.** Las quince lecturas se crean juntas y se
   esperan con un solo `Promise.all`; cada una sigue condicionada por los
   mismos permisos y módulos y llama al mismo servicio que su sección.
4. **Inventario lee los avisos mientras arma la lista.** Los ocho conteos
   empiezan antes de leer los filtros y la lista, y se esperan al final; su
   promesa común lleva un `catch` vacío para que un fallo no quede «sin
   manejar» mientras se espera la lista (al esperarla se lanza igual). Los
   filtros y los campos personalizados se leen juntos.
5. **Dos índices de expansión** (migración `20261201180000_wms91_indices`):
   - `stock_balance(organizationId, status, locationId)`: contar o listar
     saldos de un estado (por inspeccionar, en restauración, el filtro de
     estado de Inventario, lo retenido) lee solo esos saldos. «Por
     inspeccionar» sin nada: 54 ms → 0.02 ms (`EXPLAIN ANALYZE`).
   - `stock_movement_line(organizationId, createdAt)`: con un periodo que no
     abarca toda la historia, MySQL lee por rango de fechas en vez de todas
     las líneas de la empresa. Un mes sin líneas: 12,500 filas y 30 ms →
     0 filas y 0.05 ms. Cuando el periodo abarca casi todo (como en la prueba
     de carga, donde todo pasó hoy) MySQL sigue eligiendo el recorrido de
     siempre, así que en la prueba no cambia nada; existe para la historia
     real con pocas ubicaciones (como una empresa que todo lo tiene en
     «General»); con muchas ubicaciones MySQL ya acota por
     `(organizationId, locationId, createdAt)` y no lo usa. Cuesta una
     entrada más por línea al escribir un movimiento.
6. **Lo que se probó y no se queda:** un pool de 10 conexiones en lugar de
   5 (`DATABASE_POOL_SIZE`) no mejoró nada con 2 núcleos (empeoró: es
   contención de CPU, no de conexiones), así que el valor por omisión sigue
   en 5.
7. **No se agrega caché.** Con lo anterior, Indicadores queda en la meta sin
   guardar cifras; un caché por proceso haría pasar la prueba de carga (las
   20 personas son la misma cuenta y piden lo mismo) sin decir nada del uso
   real, donde cada carga de Indicadores suele ser distinta.

## Resultados (p95 en ms, 10,000 productos)

Equipo: 4 núcleos, 16 GB, MySQL 9.4 en la misma máquina, app compilada
(`next start`, un proceso). «Antes» es el código anterior a este paso sin
los dos índices; «después», este paso. Mismos datos y estadísticas al día.
`solo` con 200 lecturas (≈10 por pantalla); `real` con 20 personas y 40
lecturas cada una (≈35 por pantalla), y una corrida más con 100 lecturas
cada una (≈90 por pantalla) para un p95 menos ruidoso.

| Pantalla | Antes · solo | Después · solo | Antes · real | Después · real (40) | Después · real (100) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Inicio | 501 | 295 | 938 | 503 | 356 |
| Inventario | 289 | 162 | 698 | 422 | 312 |
| Inventario, página | 310 | 201 | 956 | 465 | 326 |
| Inventario, búsqueda | 338 | 167 | 887 | 479 | 402 |
| Ficha de producto | 82 | 80 | 291 | 405 | 274 |
| Movimientos | 98 | 83 | 309 | 456 | 245 |
| Movimientos de un producto | 75 | 74 | 328 | 519 | 299 |
| Por caducar | 108 | 103 | 400 | 402 | 201 |
| Avisos | 47 | 46 | 172 | 256 | 156 |
| Incidencias | 57 | 88 | 186 | 374 | 242 |
| Indicadores | 739 | 257 | 964 | 463 | 356 |
| Indicadores, 90 días | 869 | 229 | 1,225 | 642 | 349 |
| Indicadores por almacén | 776 | 258 | 1,054 | 626 | 432 |
| Búsqueda global | 96 | 96 | 183 | 231 | 182 |
| Búsqueda global, número | 84 | 94 | 201 | 226 | 166 |
| Tareas | 80 | 86 | 448 | 355 | 265 |
| Pedidos | 47 | 47 | 345 | 332 | 186 |
| Conteos | 61 | 64 | 371 | 417 | 211 |
| Sin acomodar | 54 | 70 | 195 | 225 | 191 |
| Reubicaciones | 81 | 88 | 172 | 210 | 224 |
| Ficha del lote | 99 | 108 | 441 | 443 | 344 |

Servicio de Indicadores (sin la página), una persona: ≈700 ms → ≈160–210
ms, con las mismas 67 consultas. Inicio pasó de lecturas en serie a una
sola espera; Inventario de ≈250–290 a ≈130–160 ms.

**Cuál corrida cuenta para la meta de PIL-06.** Con 20 personas, el p95 de
40 lecturas por persona es ruidoso (es la segunda lectura más lenta de unas
35 por pantalla): en una corrida después de este paso todas las pantallas
quedaron bajo 500 ms (peor, Indicadores con 448), y en la de la tabla,
cuatro quedaron sobre la meta (Inicio 503, Movimientos de un producto 519,
«Por almacén» 626 e Indicadores 90 días 642). **Para la meta cuenta la
corrida con 100 lecturas por persona** (≈90 por pantalla, columna
«real (100)»), donde todas quedan bajo 500 ms; la peor es «Indicadores por
almacén», con 432 ms. Con 40 lecturas el resultado depende de la corrida y
no basta para afirmar ni negar la meta. Antes, con el mismo script, Indicadores, Inicio e
Inventario pasaban de 700 ms a 1.2 s.
Con 100 y 1,000 productos, después de este paso todo queda bajo 340 ms de
p95 con 20 personas.

## Lo que no llega: el servidor de 2 vCPU

Se simuló el servidor real fijando Node y MySQL a dos núcleos (`taskset` y
`docker update --cpuset-cpus`) y el generador de carga a los otros dos. Con
una persona todo queda bajo 320 ms; **con 20 personas a la vez no llega a
la meta**: Indicadores, Inicio, Inventario, la ficha del lote y algunas
otras quedan entre 500 y 1,000 ms de p95. La causa es CPU: cada lectura del
recorrido cuesta en promedio ≈150 ms de CPU entre MySQL (≈90 ms) y Node
(≈55 ms), y las ráfagas de 20 personas llenan los dos núcleos. Ni el pool de
conexiones ni los índices lo cambian.

Lo que más pesa en Node y en MySQL después de este paso son **lecturas de
permisos repetidas**: cada servicio vuelve a comprobar permiso, módulo,
almacén activo y alcance (`assertModulePermission`, `activeFacilityOf`,
`locationScopeWhere`, `loadScope`), unas 10 a 13 consultas cada vez. Inicio
manda así unas 211 consultas para unas 20 lecturas útiles; «Por
inspeccionar» manda 14 y solo una es el conteo. Memorizarlas por petición
(como ya hace `getModuleAccess` con `cache` de React) bajaría mucho el costo
de todas las pantallas, pero cambia la ruta de autorización y en una Server
Action podría decidir con permisos leídos antes de un cambio de la misma
petición: se propone como **paso propio con revisor de seguridad**, no aquí.
Las otras salidas, sin tocar código, son una instancia con más núcleos o
MySQL en otra máquina.

## Consecuencias

- Mismos resultados: los escenarios con resultado conocido de
  `tests/inventory/indicators.int.test.ts`, `dashboards.int.test.ts` y
  `day-summary.int.test.ts` siguen igual, y los topes de consultas de esas
  pruebas no cambiaron.
- La migración es solo de expansión (dos índices). Escribir un movimiento
  cuesta una entrada de índice más por línea; escribir un saldo, una más.
- `scripts/load-test.mts` mide además Tareas, Pedidos, Conteos, «Sin
  acomodar» y Reubicaciones, que son de uso diario y no estaban.

## Pendiente

- Memorizar por petición las lecturas de permisos, almacén activo y alcance
  (paso propio con revisión de seguridad; ver arriba).
- Medir en el servidor real (2 vCPU) y decidir entre esa memoria, una
  instancia mayor o MySQL aparte.
- Con datos reales de meses, volver a medir Indicadores: la prueba de carga
  pone toda la historia en el periodo, que es el peor caso para cada
  consulta pero no ejercita el índice por fecha.
- Las consultas con `include` anidado (pedidos despachados y surtidos)
  mandan sus consultas hijas aunque la principal no traiga filas; son baratas
  pero cuestan un viaje y CPU de Node.
