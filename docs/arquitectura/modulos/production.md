# Módulo Producción (`production`)

Carpeta `src/modules/production`. Contrato `productionModule` (`contract.ts`):
opcional (`required: false`), depende de `inventory` (lo que se produce y se
consume son existencias), usa `catalog`, dueño de los permisos
`production.*`, sin límites propios. **Disponible desde WMS-27** (ADR 0066):
el personal de plataforma ya puede activarlo; antes estaba anunciado (ADR
0062). Precio, nombre comercial y textos del sitio son del fundador.

## Responsabilidad

Recetas en la ficha del producto (WMS-27), órdenes de producción
(WMS-28, ADR 0073) y solicitudes de producción desde el piso (WMS-28B,
ADR 0075) y reportes de producción con su merma (WMS-29, ADR 0087); el
cierre llega con WMS-31. Desde WMS-28 **aparta** existencias (reservas de
los materiales de una orden liberada) y crea tareas «Surtir a producción».
Desde WMS-29 **consume y produce**: el movimiento `PRODUCTION`, su reversa
y el `DISPOSAL` de la merma los escribe Inventario (`production-entry.ts`,
`postDisposal`) con lo que Producción decide; Producción no escribe saldos
por sí mismo.

Desde WMS-29B (ADR 0107) una orden puede ser **de reproceso**
(`production_order.kind = REWORK`, sin receta): restaura un producto que
está en «En restauración», dañado o rechazado, con repuestos opcionales.
Liberarla **retiene** lo que se restaura (`holdStock` de Inventario, fuente
`production_order_line`); el reporte lo saca de su retención
(`planHeldTakes`) y lo restaurado entra en inspección como todo lo
producido; la reversa lo vuelve a retener; cerrar y cancelar sueltan la
retención (`releaseHoldsOf`).

## Servicios públicos (`index.ts`)

| Qué | Para qué |
| --- | --- |
| `productionModule` | Contrato, para `src/modules/registry` |
| `createRecipe` | «Agregar receta»: la receta con su versión 1 en borrador (sale el producto, 100 % del costo) |
| `startRecipeChange` | «Cambiar receta»: la siguiente versión en borrador, copiada de la vigente; si ya hay borrador, ese |
| `updateRecipeDraft` | «Para cuánto» del borrador |
| `setRecipeInput`, `removeRecipeInput` | Materiales del borrador (`resolveConversion`, merma esperada) |
| `setRecipeOutput`, `removeRecipeOutput` | Lo que sale del borrador (cantidad y parte del costo) |
| `activateRecipeVersion` | Revalida bajo candado, retira la vigente y activa el borrador |
| `discardRecipeDraft` | Deja el borrador descartado |
| `getProductRecipe`, `getRecipeVersion`, `listRecipeVersions` | Lecturas (ficha, borrador, historial; «Se usa en») |
| `activeRecipeOf(tx, productId)` | La versión vigente dentro de la transacción de otro servicio |
| `setRecipeArea` | Área de producción que la receta propone a sus órdenes (WMS-28) |
| `createProductionOrder`, `updateProductionOrder` | Borrador de una orden: copia la receta vigente escalada a su cantidad; guardar la vuelve a copiar (WMS-28) |
| `releaseProductionOrder` | Aparta cada material (`pickSources`, lo que caduca antes primero, solo del alcance de quien libera); `short`/`takeWhatThereIs`; con `production.materials.mode = issue` crea las tareas `ISSUE` (`setAsideForProduction` de Inventario) |
| `cancelProductionOrder` | Libera lo apartado y cancela sus tareas sin recoger (una recogida se entrega antes) |
| `setProductionOrderAssignees` | Personas de una orden abierta (miembros que pueden reportar producción y alcanzan el área) |
| `getProductionOrder`, `listProductionOrders`, `listProductionAreas`, `listProductionPeople`, `listProducibleProducts` | Lecturas (ficha con lo apartado por material, lista paginada del almacén activo, áreas, personas, productos con receta vigente) |
| `PRODUCTION_ORDER_PROCESS` | La orden como documento del motor de procesos (operación «Orden liberada») |
| `listRequestableProducts` | «Queda poco»: lo que la persona puede pedir (solo id, nombre y unidad; nunca existencias), o por qué no puede (algo a su nombre) (WMS-28B) |
| `submitProductionRequest` | «Pedir producción»: revisa las tres condiciones bajo el candado de su membresía y guarda la solicitud; avisa a quien decide (WMS-28B) |
| `acceptProductionRequest` | Nace la orden a nombre de quien acepta y queda liberada (o en borrador); `short`/`take`/`draft`; `repeated` (WMS-28B) |
| `rejectProductionRequest`, `cancelProductionRequest` | Rechazar con motivo; cancelar (solo quien pidió) (WMS-28B) |
| `getProductionRequest`, `listProductionRequests`, `countProductionRequestsToDecide` | Lecturas: la solicitud con la pantalla de decisión (existencias del producto y de sus materiales dentro del alcance de quien decide), lista paginada, cuántas esperan (WMS-28B) |
| `createReworkOrder`, `updateReworkOrder` | Borrador de una orden de reproceso (WMS-29B): de dónde sale lo que se restaura (producto, ubicación, estado, lote y series), cantidad y repuestos por clave; guardar vuelve a validar todo; el producto no cambia |
| `listReworkSources`, `getReworkDraft` | Lo que se puede restaurar en el almacén activo y dentro del alcance (sin lo retenido), y el borrador como lo muestra su formulario (WMS-29B) |
| `productionOpenWork` | Trabajo a medias al quitar el módulo (borradores sin activar, órdenes abiertas, solicitudes por atender) |
| `recipe-rules.ts`, `recipe-states.ts` | Reglas puras: porcentajes, partes del costo, qué impide activar, ciclos (`findRecipeCycle`), estados (`RECIPE_VERSION_TRANSITIONS`) |
| `order-rules.ts`, `order-states.ts` | Reglas puras de la orden: escalar la receta (materiales hacia arriba, salidas hacia abajo), estados (`PRODUCTION_ORDER_TRANSITIONS`), `formatProductionNumber` |
| `request-rules.ts`, `request-states.ts` | Reglas puras de la solicitud: cerca del mínimo (`isNearMinimum`), para cuánto alcanza el material (`reachableQuantity`), estados (`PRODUCTION_REQUEST_TRANSITIONS`), `formatProductionRequestNumber` |
| `search.ts` | `PRODUCTION_SEARCH_SOURCES` (WMS-66, ADR 0081): órdenes `OP-` y solicitudes `SP-` por número (confirmadas con `getProductionOrder`/`getProductionRequest`) |

Cada servicio empieza con `assertModulePermission` (`production.recipe.*`
o `production.order.*`). Candados: un cambio del borrador bloquea su
`recipe`; activar bloquea primero `recipe_lock` (una fila por empresa, que
no se borra; activar exige haberla bloqueado) y después la receta, así dos
activaciones no forman un ciclo. `listRecipeVersions` se pagina en la base
(20 por página). En una terminal compartida con PIN la receta se lee y no se
cambia (`TERMINAL_DESK_ONLY` de `platform/authorization`).

**Órdenes (WMS-28, ADR 0073).** Candados: liberar y cancelar, productos
de los materiales (de una vez) → la orden (`lockRows(tx,
"productionOrder", …)`) → capacidad → progreso del proceso; **una
operación que bloquea productos nunca toma el almacén antes que ellos**
(también WMS-29 y WMS-31). Crear, guardar y cambiar personas no bloquean
productos y toman primero el almacén en compartido (`lockRows` con `mode:
"share"`, por la llave primaria, como todo candado: ADR 0074), y chocan con
`changeTree`, que lo tiene en exclusivo. El área no se
bloquea: con órdenes abiertas no cambia de uso, no se archiva ni queda bajo
Cuarentena o Restauración (`hierarchy.ts` lo lee de la tabla), y liberar la
vuelve a leer. Una tarea `ISSUE` la ejecuta Inventario:
cada paso bloquea producto → ubicaciones → orden de producción → tarea,
como el surtido bloquea su pedido. Una orden existe solo para quien alcanza
su área. Liberar vuelve a comprobar bajo candado que la versión copiada
siga vigente y que producto y materiales sigan activos con la misma unidad;
si la receta cambió, no se libera hasta «Usar la receta vigente» (guardar
el borrador). Las reservas llevan la fuente `production_order_line` + id de
la línea (`PRODUCTION_ORDER_LINE_SOURCE` de Inventario).

**Solicitudes (WMS-28B, ADR 0075).** Pedir exige no tener nada a su nombre
(órdenes `RELEASED`/`IN_PROGRESS` asignadas, etapas de proceso tomadas,
tareas de almacén asignadas y abiertas; lo disponible sin tomar no cuenta),
un producto con receta vigente cuya área está en su alcance y en su almacén
activo, y su disponible de toda la empresa en o debajo de mínimo × (1 +
margen) (`productsNearMinimum` de Inventario, que no devuelve cantidades).
Decide quien tiene `production.request.decide` y alcanza el área. **Aceptar
no da permisos sobre órdenes**: corre los núcleos internos de `orders.ts`
(`createOrderUnderLock`, `releaseUnderLock`, no exportados en `index.ts`)
solo para la orden de esa solicitud. Candados al aceptar: productos de los
materiales → la solicitud (actualización condicionada `status =
'SUBMITTED'`, que decide entre dos personas a la vez) → almacén compartido
(`shareFacility`) → la orden nueva → progreso. `production_order.requestId`
(único, inmutable) liga la orden a su solicitud; quien aprobó es quien
decidió la solicitud.

**Reportes (WMS-29, ADR 0087).** `reportProduction` (`reports.ts`):
«Hice N» y piezas malas con motivo sobre una orden liberada o en proceso;
nunca más de lo que falta (bajo el candado de la orden). Consumo
automático y acumulado (`report-rules.ts`: `consumeNow`, `produceNow`,
`cumulativeThatFits`, `goodThatFits`): materiales `ceil_paso(receta × (buenas
+ malas acumuladas) ÷ base)` menos lo ya consumido, salidas `floor_paso`
con las buenas acumuladas. De dónde: lo apartado de la línea al alcance de
quien reporta, menos lo que una tarea `ISSUE` abierta todavía tiene que
llevar (sin depender del ajuste vigente), luego lo libre con `pickSources`
(en modo `issue`, solo dentro del área; `planMaterialTakes` de Inventario). Si no alcanza, no guarda
y responde qué falta y para cuánto alcanza. Lo hecho entra en `INSPECTION`
en el área con un lote nuevo (`lot-numbering.ts`: nomenclatura de la
empresa o `OP-0001-01`), costeado con los materiales que tienen costo
repartidos por la parte del costo de las salidas que entran (un material
sin costo aporta cero y la ficha lo nombra a quien lee costos; solo si
ningún material de la orden tiene costo entra sin costo, y si no el valor
es explícito aunque sea 0, WMS-92). Con personas asignadas reportan
ellas y quien crea órdenes. El primer reporte pasa la orden a
`IN_PROGRESS` (antes de bloquear ubicaciones), espera las etapas de la
operación «Producción reportada» y empieza el proceso del lote
(`production.batch`, `report-process.ts`). Foto según
`production.report.photo` (propósito `production_report_photo`,
`reachesProductionReport`). `reverseProductionReport`: reversa entera
mientras lo producido siga intacto en inspección (`reverseProduction` de
Inventario), re-aparta lo que había salido de lo apartado; exige alcanzar
todas las ubicaciones que el reporte tocó.
`reportMaterialScrap` (`scrap.ts`): `DISPOSAL` con `postDisposal(…,
{ takesAvailable: true })` después de consumir lo apartado; tipo de
aprobación propio `production.scrap`. `warnMaterialShortage`: aviso
`production.material_short`. Rastreo: `findProductionOrderByNumber` y
`traceProduction` (lo que la pantalla de rastreo y la ficha del lote
agregan a lo de Inventario). Candados del reporte: productos → orden →
estado → ubicaciones → capacidad → nomenclatura → progreso → archivos.

**Cierre (WMS-31, ADR 0093, `close.ts`):** `closeProductionOrder` (permiso
`production.order.close`) cierra una orden `IN_PROGRESS` con lo hecho;
con faltante (buenas < pedido) exige motivo; `CLOSED` repetido responde
`repeated`; `DRAFT`/`RELEASED` se cancelan, no se cierran. Rechaza con una
tarea `ISSUE` con la carga en camino o con una merma de material esperando
autorización; cancela las `ISSUE` sin recoger, libera todo lo apartado de
las líneas con `releaseReservations` (lo del área queda libre ahí), escribe
`CLOSED` y completa la operación de proceso «Orden cerrada»
(`PRODUCTION_ORDER_CLOSED_OPERATION`, `IN_PROGRESS → CLOSED`) antes de
`reachMilestone(CLOSED)`. Aviso `production.order_closed` a quien pidió la
solicitud y a los asignados. Candados: todos los productos de la orden →
orden → tareas `ISSUE` → progreso; sin almacén ni ubicaciones.
`getProductionOrderClosing` (`production.order.read`): conciliación
derivada (pedido, buenas, malas, faltante; por salida lo verificado según
`quality_inspection_result`, en verificación y sin verificar; por material
previsto, consumido, merma y apartado sin usar; costos solo con
`inventory.cost.read`). El documento de proceso del lote
(`PRODUCTION_BATCH_PROCESS`) se declara ahora en Inventario
(`production-batch.ts`) y Producción lo reexporta: su operación nueva «Se
guardó» (`PRODUCTION_BATCH_STORED_OPERATION`) la completa Inventario
cuando todo el lote está decidido y sin acomodos abiertos
(`settleProductionStored`; también al cancelar un acomodo y, con el gancho
`settle` del motor, cuando la etapa queda lista tras una etapa manual).
La ficha del lote dice lo aprobado que quedó en el área sin tarea
(`leftInArea`, con «Cambiar de lugar»).

**Pedido del cliente ligado a producción (WMS-79, ADR 0094,
`make-to-order.ts`):** `makeToOrder` (expuesto por `src/modules/registry`)
es lo que la aplicación entrega a los servicios del pedido de salida de
Inventario (`releaseOutboundOrder`, `createWave`, `askProductionAgain`): `areasFor` (áreas antes
de los candados), `makeable` (bajo los candados: receta vigente y área de la
receta o la única del almacén; nada sin Producción activo), `ask` (crea las
solicitudes ligadas, `production_request.lineWaitId`, a nombre de quien
libera, sin las tres condiciones de la solicitud manual, y avisa a quien
decide sin nombrar el pedido); las solicitudes por atender de una espera
que se cierra las cancela Inventario (`cancelAskedFor`). Aceptar una solicitud ligada no asigna
personas por omisión y se rechaza si su espera ya no está abierta («Ya no
hace falta para el pedido: recházala»). Rechazar la solicitud, cancelar la
orden o cerrarla con menos de lo que espera el pedido avisa
`production.outbound_waiting` (`noticeOrderStillWaits`) a quien libera
pedidos en ese almacén. `lineWaitOfReport` lo usa la verificación (Calidad)
para apartar lo aprobado para el pedido. Pantallas: `outboundOrderFor`
(«Para el pedido PS-0001 de …» solo a quien lee pedidos y alcanza el
almacén) y `productionForOutboundOrder` (la solicitud y la orden de cada
línea, solo a quien las lee y alcanza el área).

## Permisos

`production.recipe.read|manage`, `production.order.read|create|release|cancel|close`,
`production.request.read|create|decide`, `production.report.create|reverse`,
`production.scrap.create`, `production.shift.manage`,
`production.output.verify`, `analytics.production.read` (WMS-33). Quién recibe cada uno: `docs/MATRIZ_ROLES_PERMISOS.md`
(sección «Producción») y ADR 0062. WMS-27 usa los de recetas; WMS-28,
`production.order.read|create|release|cancel` (`close` lo usa WMS-31) y
`production.report.create` solo para saber a quién se puede asignar;
WMS-28B, `production.request.read|create|decide`; WMS-29,
`production.report.create|reverse` y `production.scrap.create`
(`production.shift.manage` sigue sin uso: no hay turnos todavía).

Roles ligados (`ROLE_MODULE`): `production_operator` (Operario de
producción) y `production_supervisor` (Encargado de producción). Sin el
módulo no dan nada.

## Tablas

| Tabla | Qué guarda |
| --- | --- |
| `recipe` | Una por producto; no se borra y su producto no cambia |
| `recipe_version` | Número, estado (`DRAFT → ACTIVE → RETIRED`, `DRAFT → DISCARDED`, disparador `recipe_version_transition`), para cuánto y su unidad; una vigente y un borrador por receta (`activeRecipeId`/`draftRecipeId` únicos) |
| `recipe_input` | Material: capturado, presentación y versión, unidad capturada, factor, cantidad en la unidad del material (`unitCode` guardada) y merma esperada |
| `recipe_output` | Lo que sale: cantidad en su unidad y parte del costo (%) |
| `recipe_lock` | Candado de activaciones de la empresa (su id es el de la empresa) |
| `production_order` | Orden `OP-0001`: almacén, área (uso «Producción»), producto, versión de la receta, cantidad, día, prioridad, notas, estado (`DRAFT → RELEASED → IN_PROGRESS → CLOSED`, `DRAFT | RELEASED → CANCELLED`, disparador `production_order_transition`) y quién la creó, liberó, canceló, empezó y cerró |
| `production_order_line` | Material de la orden: cantidad escalada (hacia arriba al paso del material), su unidad, lo de la receta y la merma esperada; en una orden de reproceso, la línea de lo que se restaura lleva `sourceStatus`, `sourceLocationId` y `sourceLotId` (WMS-29B, `CHECK`) |
| `production_order_line_unit` | Series de lo que restaura una orden de reproceso; solo cambian en borrador (WMS-29B) |
| `production_order_output` | Lo que sale: cantidad esperada (hacia abajo) y parte del costo |
| `production_order_assignee` | Personas asignadas (cambian hasta cerrar o cancelar) |
| `production_report` | Reporte `R-01` de una orden: movimiento `PRODUCTION` (único), buenas, malas y su motivo, código de lote, quién y cuándo; se marca revertido una vez (con su movimiento de reversa) y nada más cambia |
| `production_report_line` | Una por línea del movimiento: material (`INPUT`, con cuánto salió de lo apartado) o salida (`OUTPUT`); suma lo ya consumido y producido |
| `production_scrap` | Merma de material de una orden: su `DISPOSAL`, línea, cantidad y motivo |
| `production_lot_numbering` | Nomenclatura de lotes de lo producido (una por empresa) |
| `production_lot_sequence` | Último consecutivo por producto (o empresa) y periodo; solo sube |
| `production_request` | Solicitud `SP-0001`: almacén, área, producto, cantidad pedida y su unidad, motivo, estado (`SUBMITTED → ACCEPTED | REJECTED | CANCELLED`, disparador `production_request_transition`), quién pidió, decidió (con motivo si rechazó) o canceló, y la espera de una línea de pedido que la originó (`lineWaitId`, WMS-79). Lo pedido no cambia y no se borra |

Materiales y salidas de una receta solo cambian mientras su versión es
borrador; los de una orden, mientras la orden es borrador (disparadores);
nada se borra. `recipe.areaLocationId` es el área que propone la receta.
`warehouse_task.productionOrderLineId` liga una tarea `ISSUE` a su línea.

## Pantallas

Bloque «Receta» de la ficha del producto (`/inventario/[id]`, componente
`receta/recipe-section.tsx`: Inventario no importa Producción),
`/inventario/[id]/receta` (borrador y «Dónde se produce») y
`/inventario/[id]/receta/versiones` (historial). Sección **«Producción»**
del menú (WMS-28): `/produccion` (lista), `/produccion/nueva`,
`/produccion/[id]` (ficha, liberar, cancelar, personas, proceso) y
`/produccion/[id]/editar` (borrador). Solicitudes (WMS-28B): bloque «Queda
poco» en «Mis tareas» (`/tareas`), `/produccion/solicitudes` (lista),
`/produccion/solicitudes/nueva` (pedir) y `/produccion/solicitudes/[id]`
(ficha y pantalla de decisión). Reportes (WMS-29): avance en la ficha de la
orden, `/produccion/[id]/reportar`, `/produccion/[id]/merma`,
`/produccion/reportes/[id]` (reporte, fotos, proceso del lote, revertir) y
`/configuracion/lotes-de-produccion`. Cierre (WMS-31):
`/produccion/[id]/cerrar` (conciliación y «Cerrar orden»; con la orden
cerrada, el resumen del cierre). Reproceso (WMS-29B): enlace «Nueva orden
de reproceso» bajo el título de Producción, `/produccion/reproceso/nuevo`
(elegir qué se restaura y el formulario) y `/produccion/reproceso/[id]`
(cambiar el borrador); la ficha, el reporte, la reversa y el cierre son los
de cualquier orden. Indicadores (WMS-33):
`/produccion/indicadores`, enlace «Indicadores de producción» bajo el título de
Producción (no es sección del menú).

## Indicadores (WMS-33, ADR 0106)

`getProductionIndicators(actor, { preset, from, to, facilityId, compare,
now })` (`indicators.ts`, permiso `analytics.production.read`): solo lectura,
todo derivado en la consulta. Periodo con las reglas puras de Inventario
(`resolvePeriod`, `previousPeriod`, `windowOf`, `timeFigures`,
`shareOf`, `shippedOnTime`), un almacén del alcance y las órdenes cuya
área está en el alcance. Devuelve las cifras principales (órdenes
cerradas, completas, a tiempo, canceladas, reportes, merma, tiempos de
liberación a cierre y al primer reporte) con las del periodo anterior, y
tablas por producto (buenas, malas, rendimiento y, con
`inventory.cost.read`, valor y costo por unidad), merma de material,
material contra receta (órdenes cerradas) y por área. Topes
`PRODUCTION_KPI_ORDERS_MAX`, `PRODUCTION_KPI_GROUPS_MAX` y
`PRODUCTION_KPI_LINES_MAX` con `truncated`; un número fijo de consultas
(menos de 50).

## Ajustes y trabajos

Ajustes (Operación › Producción): `production.materials.mode` (`direct` por
omisión, `issue`) y `production.release.short` (`ask` por omisión,
`block`), y `production.request.low_margin` (`0`, `10`, `25` por omisión,
`50` %; WMS-28B) y `production.report.photo` (`required` por omisión,
`optional`, `off`; WMS-29). Sin trabajos en segundo plano. Avisos
(`notices.ts`): `production.request_to_decide`,
`production.request_answered`, `production.order_from_request` y
`production.material_short` (WMS-29), `production.order_closed` (WMS-31) y `production.outbound_waiting` (WMS-79). Aprobación: `production.scrap`
(`approvals.ts`, apagada por omisión).

## Bitácora

`production.recipe_created`, `production.recipe_activated`,
`production.recipe_discarded`, `production.recipe_area_changed`,
`production.order_created`, `production.order_changed`,
`production.order_released`, `production.order_cancelled`,
`production.request_created`, `production.request_accepted`,
`production.request_rejected`, `production.request_cancelled`,
`production.reported`, `production.report_reversed`,
`production.scrap_reported`, `production.lot_numbering_changed`,
`production.material_short`, `production.order_closed`.

**Almacén archivado (WMS-82, ADR 0077).** `shareFacility` (crear, guardar,
cambiar personas, aceptar una solicitud) rechaza un almacén archivado con la
misma lectura con candado. `submitProductionRequest` toma el almacén
compartido entre la empresa y la membresía. Archivar un almacén se rechaza
con órdenes abiertas o solicitudes por atender de ese almacén.

## ADR

0062 (roles y permisos de producción y calidad), 0066 (recetas), 0073
(órdenes de producción), 0075 (solicitudes de producción), 0087
(reporte de producción), 0093 (cierre de la orden y producto a su lugar),
0094 (pedido del cliente ligado a producción), 0106 (indicadores de
producción y calidad), 0107 (orden de reproceso).

## Pruebas

`src/modules/production/*.test.ts` (reglas y estados),
`tests/production/recipes.int.test.ts` (servicio, base, ciclos y
activaciones simultáneas, roles, solo lectura, entre empresas) y
`tests/production/module-guard.int.test.ts` (guarda del módulo),
`tests/production/indicators.int.test.ts` (indicadores: escenario con
resultado conocido, periodo anterior, alcance, roles, costos, módulo y
consultas),
`tests/production/rework.int.test.ts` (orden de reproceso: retención,
reporte, costo, reversa, cancelar y cerrar, series, lotes, alcance y dos
empresas),
`tests/production/close.int.test.ts` (cierre, conciliación, acomodo de lo
aprobado y «Se guardó"), `tests/production/make-to-order.int.test.ts`
(pedido ligado a producción, WMS-79) y
`tests/production/reports.int.test.ts` y `case-5-5.int.test.ts` (WMS-29:
consumo, no producir de más, faltante, costo, lotes, series, subproductos,
reversa, merma con y sin autorización, concurrencia, alcance, rastreo,
proceso, plan vencido, foto), `tests/production/orders.int.test.ts` (órdenes: escalar la receta,
disparadores, liberar con faltante, PC-2 con liberaciones simultáneas,
lotes y series, surtir al área de punta a punta, cancelar, receta cambiada,
proceso, roles, solo lectura, alcance y entre empresas) y
`tests/production/requests.int.test.ts` (solicitudes: las tres
condiciones, margen, forma de la lista sin cantidades, quién decide,
pantalla de decisión dentro del alcance, aceptar con y sin material,
Almacén sin permisos de órdenes, decisiones simultáneas, avisos, solo
lectura, entre empresas, disparadores).
