# MOD-C1 · Plan técnico

2026-12-05 · Rama `Reacomodo` · ADR 0109.

**Estado: implementación autorizada por el fundador (2026-12-07, rama
`Reacomodo`).** Aprobó D-1 a D-8, D-11 y D-12 (sección 13) y, al revisar
el ADR 0110 el 2026-12-05, resolvió D-5b: los términos no cambian en
MOD-C1. Con la autorización de implementación aprobó D-13 y fijó las
condiciones de la migración de derechos (D-10). El diseño de
implementación está en el **ADR 0110** (`docs/adr/0110-implementacion-mod-c1.md`),
que manda sobre este plan donde los dos difieran. La migración de derechos
se escribe pero **no se ejecuta sobre datos de empresas** sin una
autorización separada para esa ejecución.

Cómo se hizo: se leyó el código vigente (commit `6e1bed8`) y se
contrastó con la documentación de MOD-A. Donde el código y los
documentos no coinciden, manda el código y la diferencia queda anotada
en la sección 1.7. Cada afirmación de la sección 1 lleva su archivo y
línea. Lo que es propuesta está marcado como propuesta.

## 0. Resumen

MOD-C1 es la **separación lógica**: que existan seis módulos que se
contratan por separado, con sus dependencias reales, y que una empresa
solo pueda usar lo que tiene. No mueve archivos ni carpetas (eso es
MOD-C2) y no rehace cómo el núcleo conoce a los módulos (eso es MOD-B2).

Qué haría, en una frase por parte:

1. **Almacén avanzado** y **Analítica** pasan a ser módulos del
   registro, con contrato y permisos propios, que dependen de Inventario.
2. Lo avanzado deja de poder **empezarse** sin Almacén avanzado; lo ya
   empezado se puede **terminar** siempre.
3. Los indicadores piden Analítica; los resúmenes operativos se quedan
   en su módulo.
4. **Calidad** depende solo de Inventario y funciona sin Producción.
5. **Producción** opera sin Almacén avanzado, con un área de producción
   que crea el sistema.
6. Las empresas existentes reciben los dos módulos nuevos con la misma
   vigencia que su Inventario (derecho adquirido, ya decidido).

Cinco hallazgos que cambian lo que decía la documentación:

| # | Hallazgo | Consecuencia |
| --- | --- | --- |
| 1 | El dueño de un permiso es su prefijo, y un módulo disponible debe tener al menos un permiso con su prefijo | Los dos módulos nuevos necesitan permisos `warehouse.*` y `analytics.*`: cambia la matriz aprobada (decisión D-3) |
| 2 | Un ajuste guardado se lee igual aunque su módulo no esté activo, y un ajuste de un módulo que la empresa no tiene no se puede cambiar, ni para apagarlo | MOD-C1 necesita la «segunda llave», que `etapas.md` dejó en MOD-B2 (decisión D-1) |
| 3 | Calidad importa siete nombres de Producción y lee dos de sus tablas | Al cambiar el contrato, dos pruebas de arquitectura fallan: hace falta un puerto que `etapas.md` dejó en MOD-C2, o excepciones nuevas (decisión D-2) |
| 4 | Varias operaciones avanzadas comparten permiso entre empezar y terminar | Si todo el permiso cambia de módulo, una empresa que pierde Almacén avanzado no podría recibir un traslado en camino ni terminar un empaque. El plan separa por operación (sección 3.2) |
| 5 | Un módulo hecho solo de lecturas sigue funcionando completo en «solo lectura» | Analítica vencida seguiría mostrando todo (decisión D-6) |

## 1. Estado actual comprobado

### 1.1 Registro y contratos

| Hecho | Evidencia |
| --- | --- |
| Hay cuatro módulos registrados: `inventory`, `purchasing`, `production`, `quality` | `src/modules/registry/index.ts:29-34` |
| Calidad declara `dependsOn: ["production"]` e `integratesWith: ["purchasing"]` | `src/modules/quality/contract.ts:18-19` |
| Producción declara `integratesWith: ["quality"]`; Inventario, `["production"]`; Compras, `["quality"]` | `src/modules/*/contract.ts` |
| El registro rechaza al arrancar: módulo repetido, más de una base, dependencia desconocida, dependencia de un módulo no disponible, ciclos, integración no correspondida, conflicto no mutuo | `src/platform/billing/registry.ts:63-144` |
| Una integración es válida si el otro la declara de vuelta **o depende de este** | `registry.ts:119-125` |
| El grafo se declara una vez por proceso y un proceso sin grafo no evalúa derechos | `src/platform/entitlements/module-relations.ts` |
| Activar, quitar y asignar plan validan con el registro, sin nombrar módulos | `src/platform/billing/modules.ts:85-240`, `provisioning.ts:203-238` |
| Consola y «Mi plan» arman la lista de módulos desde el registro | `src/app/interno/empresas/[id]/plan-tab.tsx:107-112`, `src/platform/billing/overview.ts:110-127` |
| Una demostración recibe todos los módulos disponibles del registro | `src/platform/billing/demo.ts:154-156` |

Consecuencia: agregar dos contratos y cambiar el de Calidad se propaga
solo a la activación, la consola, «Mi plan» y las demostraciones. No hay
listas de módulos fijas en esos caminos.

### 1.2 Cómo se decide a qué módulo pertenece cada cosa

| Hecho | Evidencia |
| --- | --- |
| El módulo dueño de un permiso es su prefijo | `src/platform/billing/guard.ts:41-44` |
| El contrato exige que cada permiso suyo empiece con su id | `src/platform/billing/contract.ts:148-154` |
| Un módulo disponible debe tener al menos un permiso | `contract.ts:145-147` |
| En solo lectura se permiten los permisos que terminan en `.read` o `.export` y `*.export.create`; lo demás se rechaza | `guard.ts:50-66` |
| Cada ajuste de operación declara su módulo en un campo aparte de su clave | `src/platform/settings/definitions.ts:18-21` |
| Los 33 ajustes de Inventario declaran `module: "inventory"`, incluidos los modos avanzados | `src/modules/inventory/settings.ts` |
| `readSetting` devuelve el valor guardado sin mirar el estado del módulo | `src/platform/settings/settings.ts` (`readSetting`) |
| `updateOperationSetting` rechaza cualquier cambio de un ajuste cuyo módulo la empresa no tiene, también volver al valor por omisión | `settings.ts:104-112` |
| Una ronda del worker declara su módulo y solo corre para empresas que lo tienen con sus dependencias | `src/modules/registry/rounds.ts:46,52,90,96`, `src/platform/jobs/rounds.ts` |

### 1.3 Almacén avanzado hoy

No existe como módulo. Sus funciones viven en `src/modules/inventory` y
en `src/platform/locations`, detrás de permisos `inventory.*` y, varias,
detrás de un ajuste apagado por omisión. «Empieza» = crea algo nuevo;
«termina» = trabaja sobre algo ya empezado.

| Función | Empieza (permiso) | Termina (permiso) | Ajuste | Tablas propias |
| --- | --- | --- | --- | --- |
| Varios almacenes | `createFacility` (`inventory.location.create`), `reactivateFacility` (`inventory.facility.reactivate`) | `archiveFacility` (`inventory.location.archive`) | Ninguno; límite `facilities` del plan | — |
| Jerarquía | `createLocation` (`…location.create`), `moveLocation`, `saveLocationLevels`, `editLocation` (`…location.update`), `restoreLocation` (`…location.archive`) | `archiveLocation` (`…location.archive`) | — | `location_level` (compartida) |
| Capacidad y restricciones | `setLocationLimits` (`…location.update`) | — | `inventory.capacity.mode` | `location_capacity`, `location_restriction` |
| Acomodo por tareas | `createPendingPutawayTasks` (`inventory.task.create`); ganchos `createPutawayTasks`, `createContainerPutawayTask` (sin permiso) | Entrega de la tarea (`inventory.task.execute`) | `inventory.putaway.mode`, `.preference` | — |
| Tarimas | `packStock` (`inventory.transfer.create`); recibir en tarima | `unpackStock`, `closeContainer`, `moveContainer` (`…transfer.create`) | `inventory.containers.mode` | `container*` (compartidas con empaque) |
| Empaque | `startPacking` (`inventory.outbound.pack`) | `packScan`, `sealPackage`, `finishPacking`… (`…outbound.pack`) | `inventory.packing.mode` | `outbound_pack_shortage` |
| Olas | `createWave` (`inventory.outbound.release`) | `cancelWave`, pasos de tareas (`…task.execute`) | `inventory.picking.mode` | `pick_wave*` |
| Cross-docking | Ganchos `sendToWaitingOrders` (sin permiso) | Entrega de la tarea | `inventory.crossdock.mode` | — |
| Reposición | `saveReplenishmentRule` (`inventory.minimum.update`), `replenishNow` (`…task.create`), ronda | `removeReplenishmentRule`, entrega de la tarea | `inventory.replenishment.mode` | `replenishment_rule` |
| Reubicaciones | `acceptSlottingSuggestion` (`inventory.slotting.read` + `…task.create`) | — | `inventory.slotting.*` | — |
| Conteos cíclicos | `createCountProgram`, `generateTodayCounts` (`inventory.count_program.manage`), ronda | Capturar y aplicar el conteo (permisos de conteos) | `inventory.abc.*` | `count_program` |
| Traslados entre almacenes | `createFacilityTransfer` (`…facility_transfer.create`), `sendFacilityTransfer` (`.send`) | `receiveFacilityTransfer` (`.receive`), `resolveFacilityTransfer` (`.resolve`) | — | `facility_transfer*` |
| Alcance por zona | `setMemberScope` (política de equipo, sin permiso de módulo) | — | — | `membership_scope` |
| Etiquetas de ubicación y tarima | Lecturas | — | — | — |

Ganchos: varios servicios de la base y de otros módulos llaman a lo
avanzado dentro de su propia transacción. Los principales: `postReceiptEntry`
(`receipt-entry.ts:258,296,450,560,576,595,610`), la entrada manual
(`movements.ts:665,799,926,930`), «Cambiar estado»
(`status-change.ts:443,761`), devoluciones de clientes
(`customer-returns.ts:1040,1601`), la producción
(`production-entry.ts:709,1164`) y la verificación de Calidad
(`quality/inspections.ts:1811,2030,2116,2419,2447`).

Dos lecturas de ajustes avanzados están en la base y deciden algo
ahí: `readyStatuses` lee el modo de empaque para saber qué pedido puede
salir (`shipment-ready.ts:25`), y `releaseCore` lee el modo de
cross-docking para dejar liberar un pedido sin nada que apartar
(`outbound-orders.ts:764`).

La API (`src/platform/api/capabilities.ts`, `src/app/api/v1/_routes`) no
expone ninguna función avanzada ni ningún indicador.

### 1.4 Analítica hoy

No existe como módulo. Cada módulo operativo tiene su pantalla.

| Qué | Permiso | Servicio | Pantalla |
| --- | --- | --- | --- |
| Indicadores de almacén, comparación, vista por almacén | `inventory.kpi.read` | `getWarehouseIndicators`, `getIndicatorsByFacility` (`inventory/indicators.ts:460,1118`) | `/inventario/indicadores` |
| Rendimiento por persona | `inventory.worker_performance.read` | Bloque del anterior (`indicators.ts:508`) | Mismo |
| Exactitud de conteos | `inventory.count_accuracy.read` | `getCountAccuracy` (`count-accuracy.ts:194`) | `/conteos/exactitud` |
| Archivo de indicadores | `inventory.export.create` + `inventory.kpi.read` | `buildExport`, tipo `indicadores` (`exports.ts:69-75`) | `/api/exportaciones/indicadores` |
| Indicadores de producción | `production.kpi.read` | `getProductionIndicators` (`production/indicators.ts:255`) | `/produccion/indicadores` |
| Indicadores de calidad | `quality.kpi.read` | `getQualityIndicators` (`quality/indicators.ts:192`) | `/calidad/indicadores` |

Se quedan en su módulo por decisión del fundador (operativos): el resumen
del día y «Trabajo abierto por persona» (`inventory.summary.read`), el
resumen diario por correo, el valor del inventario, y los reportes y la
comparación de proveedores de Compras.

Indicadores que dependen de lo avanzado: rendimiento por zona
(`indicators.ts:939-988`), tiempo de recepción a acomodo
(`indicators.ts:342-347,406-412`) y la vista por almacén
(`indicators.ts:1118-1236`).

### 1.5 Calidad y Producción hoy

| Hecho | Evidencia |
| --- | --- |
| Calidad importa de Producción: `OUTPUT_VERIFIED_NOTICE`, `PRODUCTION_BATCH_PROCESS`, `PRODUCTION_BATCH_VERIFICATION_OPERATION`, `formatProductionNumber`, `formatReportNumber`, `lineWaitOfReport`, `reachesProductionReport` | `src/modules/quality/inspections.ts:30-38` |
| Dos de esos siete ya están definidos en Inventario y Producción solo los reexporta | `src/modules/inventory/production-batch.ts:20,73` |
| Ninguno de los siete llama al guard de Producción: sin Producción no lanzan | Lectura de cada función |
| Calidad lee `production_report` y `production_report_line` en seis lugares | `inspections.ts:452,570,1279,2491,2905`; `quality/indicators.ts:147,177` |
| Con Calidad activa se usan los permisos de Calidad; los de Producción solo cuando Calidad no lo está | `inspections.ts:236-273` (`accessFor`) |
| Orígenes de una verificación: producido (datos de Producción), recibido (datos de Compras), devuelto y «otro» (datos de Inventario) | `inspections.ts:542-712` |
| Planes y defectos solo usan Calidad y el catálogo | `quality/plans.ts`, `defects.ts` |
| La «Verificación» de un lote es una operación del documento de proceso `production.batch`, que lee con `production.order.read` | `inventory/production-batch.ts:73-108` |
| El menú no tiene sección de Calidad: se llega desde Producción o desde «Por inspeccionar» | `src/components/app-shell/nav.ts:21` |
| El formulario del plan de inspección ofrece siempre «Lo producido» | `src/app/(app)/inventario/[id]/inspeccion/page.tsx:41-43,180,191` |
| El sitio y los términos dicen que Calidad se contrata con Producción | `(sitio)/precios/price-calculator.tsx:40-64`, `precios/page.tsx:36-38,152`, `(sitio)/page.tsx:185-186`, `funciones/page.tsx:364`, `terminos/page.tsx:63-65` |
| La matriz aprobada lo dice | `docs/MATRIZ_ROLES_PERMISOS.md:265` («Calidad no se contrata sin Producción (D9)») |

Con solo Inventario y Calidad funcionan hoy, sin cambiar nada del código
de servicios: planes, defectos, verificación de lo devuelto, «otro» y
liberación de cuarentena. Lo producido y lo recibido simplemente no
aparecen, porque no hay datos.

Producción exige un área de la jerarquía: `areaOf` pide una ubicación de
uso «Producción» (`production/orders.ts:367`) y la única forma de tener
una es crearla o editarla en Ubicaciones. La base de datos exige nivel a
toda ubicación que no sea «General» (`location_general_check`).
«Preparación» y tránsito nacen con el nivel más amplio de su almacén
(`platform/locations/staging.ts`, `transit.ts:68`).

### 1.6 Modelo comercial hoy

| Hecho | Evidencia |
| --- | --- |
| Lo que una empresa puede usar son filas de `entitlement` (`MODULE` o `LIMIT`), únicas por empresa y clave, con vigencia | `prisma/schema.prisma:935-956` |
| `plan_version`, `plan_module_price` y `plan_offer` existen, pero ningún código de la aplicación los lee ni los escribe; solo una prueba de esquema | Búsqueda en `src/` y `scripts/`; `tests/platform/commercial-schema.int.test.ts` |
| Un módulo se asigna sin tener precio en ninguna tabla | `provisioning.ts`, `modules.ts` |
| Los precios que ve el público son una lista de referencia fija con cuatro módulos | `src/platform/billing/prices.ts:10-66` |
| Los términos enumeran los módulos; su versión vigente es `2026-11-30` | `(sitio)/terminos/page.tsx:43-66`, `src/platform/legal/documents.ts:12` |

### 1.7 Diferencias entre la documentación y el código

| Documento | Decía | El código dice | Efecto en el plan |
| --- | --- | --- | --- |
| `migracion.md`, sección 4 | Los módulos nuevos necesitan una versión nueva del plan en `plan_module_price` | Nada usa esas tablas | No hace falta: no se tocan planes ni precios |
| `etapas.md`, MOD-C1 | «Ubicaciones de sistema sin nivel (E-55)» | La base exige nivel a toda ubicación que no sea «General» | Quitar el nivel exige relajar un `CHECK` y arriesga `volver`. Se propone no hacerlo en MOD-C1 (decisión D-8) |
| `etapas.md`, MOD-C1 | «Las integraciones de Almacén avanzado necesitan antes la segunda llave de MOD-B2» | Confirmado, y además la necesita la lectura de ajustes | Decisión D-1 |
| `dependencias.md`, 2.0 c | El puerto de Producción hacia Calidad es de MOD-C2 | Sin él, cambiar el contrato rompe dos pruebas de arquitectura | Decisión D-2 |
| `migracion.md`, sección 4 | «Calidad sin Producción: ninguna migración. Quien tiene Calidad ya tiene Producción» | Cierto para las filas; pero desde MOD-B una empresa con Calidad vigente y Producción vencida tiene Calidad en solo lectura, y con MOD-C1 volvería a operar | Sección 5, caso 3 |
| `AGENTS.md` | `navigation.int.test.ts` | Está en `src/app/(app)/navigation.int.test.ts` | Ninguno |
| Matriz, fila `inventory.dashboard.read` | «Panel» | Concedido a siete roles; ningún código lo comprueba | Observación O-9: se anota, no se corrige en MOD-C1 |

## 2. Alcance

### 2.1 Qué entra en MOD-C1 y qué no

| Tema | MOD-C1 | Después |
| --- | --- | --- |
| Contratos `warehouse` y `analytics`, y cambio del de Calidad | Sí | — |
| Permisos con prefijo nuevo y matriz actualizada | Sí | Que cada módulo declare sus permisos: MOD-B2 |
| Llave de módulo en ajustes y puntos de creación de lo avanzado | Sí (si se aprueba D-1) | El resto de MOD-B2 |
| Indicadores detrás de Analítica | Sí, donde están hoy | Motor en `src/modules/analytics` e indicadores aportados: MOD-C2 |
| Calidad sin Producción | Sí | Verificación básica a Inventario: MOD-C2 |
| Producción sin Almacén avanzado (área de sistema) | Sí | — |
| Derechos de las empresas existentes | Sí, una migración de expansión | — |
| Mover archivos o carpetas | **No** | MOD-C2 |
| Partir `platform/locations`, mudar `platform/catalog` o `platform/contacts` | **No** | MOD-C2 |
| Aportaciones al núcleo, ciclo del núcleo, escrituras cruzadas | **No** | MOD-B2 |
| Recorridos finales y matriz completa de pantallas | **No** | MOD-D2 |
| Precios, planes y paquetes | **No** | Decisión comercial aparte |

Los módulos nuevos necesitan un lugar para su contrato. Se propone una
carpeta mínima por módulo (`src/modules/warehouse` y
`src/modules/analytics`) con dos archivos: `contract.ts` e `index.ts`.
Es crear, no mover: ningún archivo existente cambia de lugar.

### 2.2 Dependencias con otras etapas

| # | Qué necesita MOD-C1 | Dónde lo puso `etapas.md` | Por qué no se puede esperar |
| --- | --- | --- | --- |
| F-1 | Segunda llave: comprobar un módulo sin que sea el del prefijo del permiso, y leer un ajuste como apagado si su módulo no está activo | MOD-B2 | Tarimas, olas, reposición, acomodo y cross-docking no tienen permiso propio; y el modo de empaque guardado bloquearía los embarques de una empresa sin el módulo |
| F-2 | Que Calidad deje de importar a Producción y de leer sus tablas | MOD-C2 (puerto «origen de verificación») | Al dejar de ser dependencia, las pruebas de arquitectura lo cuentan como cruce no permitido |

Ninguna se implementa por conveniencia: son las decisiones D-1 y D-2, que
el fundador aprobó el 2026-12-05 con alcance limitado (sección 13).

## 3. Diseño propuesto

### 3.1 Registro y dependencias

Contratos objetivo:

| Módulo | `dependsOn` | `integratesWith` | Disponible |
| --- | --- | --- | --- |
| `inventory` | — | `production` | Sí, base obligatoria |
| `warehouse` | `inventory` | — (ver nota) | Sí |
| `analytics` | `inventory` | — (ver nota) | Sí |
| `purchasing` | `inventory` | `quality` | Sí |
| `production` | `inventory` | `quality` | Sí |
| `quality` | `inventory` | `production`, `purchasing` | Sí |

Nota: las integraciones de Almacén avanzado con Compras, Producción y
Calidad, y de Analítica con cada módulo, existen como comportamiento
(recibir en tarima, indicadores de producción). Declararlas en los
contratos es una decisión del fundador porque
`tests/modularity/contracts.int.test.ts` fija las relaciones contra
`dependencias.md` (decisión D-4). Si se declaran, el registro exige que
los dos lados lo hagan.

Garantías que ya da el registro y que el plan no cambia: sin ciclos, sin
dependencias inexistentes, sin módulo disponible que dependa de uno no
disponible, integraciones correspondidas. Calidad debe declarar
`integratesWith: ["production", "purchasing"]` en el mismo cambio en que
deja de depender de Producción; si no, el registro no arranca
(`registry.ts:119-125`).

Orden de registro: `inventory`, `warehouse`, `analytics`, `purchasing`,
`production`, `quality`.

### 3.2 Permisos

Regla propuesta, por operación y no por pantalla:

- Un permiso que solo protege **empezar** o **leer** algo avanzado pasa a
  `warehouse.*`.
- Un permiso que también protege **terminar** algo que ya movió
  existencias se queda en `inventory.*`, y su punto de creación lleva la
  llave de módulo. Así una empresa que pierde Almacén avanzado puede
  recibir un traslado en camino, terminar un empaque o archivar una
  ubicación, y no puede empezar nada nuevo.

Propuesta de cambios en la matriz (los roles que tienen cada permiso no
cambian):

| Permiso hoy | Propuesta | Motivo |
| --- | --- | --- |
| `inventory.location.create` | `warehouse.location.create` | Solo crea almacenes y ubicaciones |
| `inventory.facility.reactivate` | `warehouse.facility.reactivate` | Solo reactiva |
| `inventory.facility_transfer.read` | `warehouse.facility_transfer.read` | Lectura |
| `inventory.facility_transfer.export` | `warehouse.facility_transfer.export` | Lectura |
| `inventory.facility_transfer.create` | `warehouse.facility_transfer.create` | Borrador: no aparta ni mueve nada |
| `inventory.facility_transfer.send` | `warehouse.facility_transfer.send` | Empieza el movimiento |
| `inventory.facility_transfer.receive` | **Se queda** | Termina lo que ya está en tránsito |
| `inventory.facility_transfer.resolve` | **Se queda** | Termina lo que ya está en tránsito |
| `inventory.count_program.read` | `warehouse.count_program.read` | Lectura |
| `inventory.count_program.manage` | `warehouse.count_program.manage` | Los conteos generados se terminan con permisos de conteos |
| `inventory.slotting.read` | `warehouse.slotting.read` | Lectura |
| `inventory.outbound.pack` | **Se queda**; `startPacking` lleva la llave | Terminar un empaque empezado |
| `inventory.location.archive` | **Se queda**; `restoreLocation` lleva la llave | Archivar es terminar |
| `inventory.location.update`, `.read` | **Se quedan** | Los usa la base (renombrar el almacén principal, elegir «Preparación», listas) |
| `inventory.kpi.read` | `analytics.inventory.read` | Indicadores |
| `inventory.worker_performance.read` | `analytics.performance.read` | Indicadores |
| `inventory.count_accuracy.read` | `analytics.count_accuracy.read` | Indicadores |
| `production.kpi.read` | `analytics.production.read` | Indicadores; pide además Producción |
| `quality.kpi.read` | `analytics.quality.read` | Indicadores; pide además Calidad |

Nueve permisos pasan a `warehouse.*` y cinco a `analytics.*`. Los nombres
son propuesta; lo que se aprueba es la matriz (decisión D-3).

Dónde quedan escritos hoy esos nombres, además de servicios y pantallas:
`policy.ts:242,259,261,302` (listas de terminal y de soporte),
`inventory/search.ts:376`, tres avisos de traslados
(`facility-transfers.ts:1173,1791,2208`),
`tests/modularity/baseline/*.txt` y los manuales. En la base de datos
solo pueden estar en `notification_email.requirement` de correos en
cola; un correo en cola con un nombre viejo quedaría sin enviar (el
aviso dentro de la app ya se entregó). No se propone ninguna traducción
de nombres viejos.

La línea base de MOD-D1 falla cuando desaparece un permiso. Aquí la baja
es intencional: se regenera en el mismo commit, con la aprobación de la
matriz como respaldo.

### 3.3 Llave de módulo (aprobada, D-1; diseño en el ADR 0110, sección 3)

Dos piezas pequeñas en el núcleo, y nada más de MOD-B2:

1. **Comprobar un módulo por su id, en dos tiempos.** Antes de la
   transacción (`assertModuleInUse`), solo para rechazar pronto: lee una
   memoria de hasta 15 s y puede estar vieja. Dentro de la transacción de
   escritura (`assertModuleInUseWithin`, con `readModuleStates` y el
   cliente de esa transacción), después del último candado y antes de la
   primera escritura: esta es la que decide. Qué operaciones llevan la
   segunda, por qué alcanza una lectura sin candado y cuáles no la
   necesitan está en el ADR 0110, sección 3.6.
2. **Ajuste efectivo.** Un ajuste cuyo módulo no está activo se lee con
   su valor por omisión, y se puede devolver a ese valor aunque el
   módulo no esté. Los ajustes avanzados pasan a declarar
   `module: "warehouse"` y sus claves no cambian:
   `inventory.capacity.mode`, `inventory.putaway.mode`,
   `inventory.putaway.preference`, `inventory.containers.mode`,
   `inventory.packing.mode`, `inventory.picking.mode`,
   `inventory.crossdock.mode`, `inventory.replenishment.mode`, los tres
   `inventory.slotting.*` y los tres `inventory.abc.*`.

Los puntos de creación cuyo permiso pasa a `warehouse.*` (crear o
reactivar un almacén, crear una ubicación, crear o enviar un traslado,
programas de conteo, aceptar una sugerencia de reubicación) ya quedan
cubiertos por el prefijo. La llave va en los que comparten permiso con
la base:

| Función | Permiso que comparte | Archivo |
| --- | --- | --- |
| `switchFacility` hacia un almacén que no es el principal | `inventory.location.read` | `platform/locations/facilities.ts:801` |
| `moveLocation`, `saveLocationLevels`, `setLocationLimits`; `editLocation` salvo el código de «General» | `inventory.location.update` | `platform/locations/hierarchy.ts:930,1081,1144,1624` |
| `restoreLocation` | `inventory.location.archive` | `hierarchy.ts:1388` |
| `setMemberScope` cuando limita a zonas | Política de equipo | `platform/authorization/team.ts:339` |
| `createPendingPutawayTasks` | `inventory.task.create` | `inventory/putaway.ts:578` |
| `packStock` | `inventory.transfer.create` | `inventory/containers.ts:436` |
| `startPacking` | `inventory.outbound.pack` | `inventory/packing.ts:435` |
| `createWave` | `inventory.outbound.release` | `inventory/waves.ts:226` |
| `saveReplenishmentRule`, `replenishNow` | `inventory.minimum.update`, `inventory.task.create` | `inventory/replenishment.ts:495,659` |

Los ganchos (`createPutawayTasks`, `sendToWaitingOrders`,
`prepareReceiptContainer`, `checkPlacement`) no llevan una comprobación
propia: quedan dormidos porque su ajuste se lee como apagado. Los puntos
que terminan algo no llevan llave.

Excepción que hay que decidir al implementar y que irá en el ADR del
paso: `checkPlacement` aplica capacidad y restricciones que ya existen.
Se propone que las restricciones se sigan respetando sin el módulo (son
datos de la empresa y protegen existencias) y que solo el modo de
capacidad se lea como el de omisión.

Rondas: `inventory.replenishment` e `inventory.cycle_counts` pasan a
declarar `module: "warehouse"`; así no corren sin el módulo. Sus claves
no cambian.

Precisado al aprobar (ADR 0110, sección 3): el ajuste efectivo vale solo
para ajustes de un módulo que no es la base, se lee con el mismo cliente
(derechos, suscripción y ajustes son tablas de empresa), una vez por
transacción, sin cambiar la firma de `readSetting`; y un ajuste de un
módulo inactivo solo se puede devolver a su valor por omisión. El
fundador limitó la llave a esto: el resto de MOD-B2 no se hace.

### 3.4 Analítica

- Las cuatro pantallas de indicadores y el archivo `indicadores` piden
  el permiso `analytics.*` correspondiente. Como el guard decide por
  prefijo, eso ya exige el módulo.
- Los indicadores de Producción y de Calidad piden además su módulo
  operativo (activo o en solo lectura), con la llave de 3.3.
- Los bloques que dependen de lo avanzado (por zona, tiempo de acomodo,
  vista por almacén) se muestran solo con Almacén avanzado en uso o en
  solo lectura. Sin él no se calculan.
- Los enlaces a indicadores (Inicio, Inventario, Conteos, Producción,
  Calidad) se pintan con el permiso nuevo.
- El ajuste `inventory.kpi.idle_days` lo leen también las sugerencias de
  reubicación; se queda como ajuste de Inventario.
- No se mueve ningún cálculo. El motor compartido y los indicadores
  aportados por registro son de MOD-C2.
- **Aprobado (D-6):** con el derecho vencido, Analítica no se ve: el
  contrato declara `whenLapsed: "closed"` y el guard niega pantallas,
  servicios y exportación con el código `module_lapsed`. No hay datos que
  borrar (los indicadores se calculan de las tablas operativas) y al
  renovar todo vuelve. Detalle en el ADR 0110, sección 6.

### 3.5 Calidad sin Producción

Contrato: `dependsOn: ["inventory"]`,
`integratesWith: ["production", "purchasing"]`.

Comportamiento objetivo:

| Empresa tiene | Qué hace Calidad |
| --- | --- |
| Inventario + Calidad | Planes y defectos; verifica lo devuelto por clientes y «otro»; libera cuarentena. No ofrece «lo producido» ni «lo recibido» |
| + Compras | Además verifica con plan lo recibido en inspección |
| + Producción | Además verifica con plan lo producido, y completa la etapa «Verificación» del lote |
| Producción sin Calidad | Sin cambio: la verificación básica de lo producido con `production.output.verify` |
| Calidad activa y Producción vencida | Calidad sigue operando. Lo producido que ya esperaba verificación se puede decidir (termina algo empezado) |

Cambios de código necesarios, además del contrato:

| Qué | Dónde | Etapa |
| --- | --- | --- |
| Importar el documento de proceso del lote desde Inventario, donde ya está definido | `quality/inspections.ts:30-38` | C1 |
| Quitar las otras cinco importaciones y las seis lecturas de tablas de Producción | `inspections.ts`, `quality/indicators.ts` | C1, con el puerto (D-2 aprobada) |
| El plan de inspección ofrece «lo producido» solo con Producción, y «lo recibido» solo con Compras | `inventario/[id]/inspeccion/page.tsx` | C1 |
| El indicador «De reportar a decidir» se muestra solo con Producción | `calidad/indicadores/page.tsx:220-228` | C1 |
| Entrada a Calidad sin pasar por Producción | Sección «Calidad» del menú, con su módulo y su permiso (D-7 aprobada) | C1 |
| Texto del trabajo abierto al quitar el módulo | `quality/deactivation.ts:37-38` | C1 |
| Sitio y calculadora de precios dejan de decir que Calidad va con Producción | `(sitio)/**`, salvo los términos | C1 (D-5 aprobada) |
| Términos | `(sitio)/terminos`, `legal/documents.ts` | Espera D-5b: cambiarlos obliga a subir la versión y a que todas las cuentas acepten de nuevo (ADR 0110, sección 8) |

Puerto (D-2 aprobada), con el patrón de `MakeToOrder`. **Corrección al
preparar el ADR:** la interfaz se define en Inventario y no en Calidad,
porque Producción no puede importar Calidad (no es su dependencia y la
prueba de arquitectura lo rechaza) y los dos dependen de Inventario. Es el
lugar que `responsabilidades.md` (3.3) ya fijaba para MOD-C2, así que no se
rehace después. Producción la implementa; la aplicación la entrega desde
`src/modules/registry` y la pasa como argumento a los servicios de
verificación. Siete métodos reemplazan las cinco importaciones y las seis
lecturas de tablas; el documento de proceso del lote se importa de
Inventario. Detalle, método por método, en el ADR 0110, sección 4.

Lo que no cambia: tablas, números `IN-0001`, permisos `quality.*`,
`production.output.verify`, los dos tipos de aprobación de pérdidas, los
propósitos de foto y la verificación básica sin Calidad.

### 3.6 Producción sin Almacén avanzado

Área de producción de sistema, con el mismo patrón que «Preparación»:

- Una función del lugar mínimo que, bajo el candado del almacén,
  devuelve el área de producción activa del almacén o, si no hay
  ninguna, crea una llamada «Producción», en la raíz, en el nivel más
  amplio y con uso «Producción».
- **Corrección al preparar el ADR:** corre en su propia transacción, antes
  de la operación que la usa. Crear una orden ya toma el almacén en
  compartido; pedirlo después en exclusivo dentro de la misma transacción
  interbloquearía dos creaciones a la vez.
- La llaman crear una orden, definir «Dónde se produce» en la receta, pedir
  producción y la orden de reproceso. El pedido a producción no la llama:
  sin área clara no pide (ADR 0094, sin cambio).
- Con el nivel más amplio no hace falta cambiar el esquema ni el
  `CHECK`. Una empresa que después contrate Almacén avanzado la ve como
  una ubicación más y puede renombrarla o crear otras.
- Orden de candados: el almacén se toma después de los productos y antes
  de cualquier ubicación, como «Preparación» (ADR 0074). Su carrera se
  agrega a `tests/server/lock-order.int.test.ts`.

### 3.7 Activación y desactivación

- Activar: `activateModule` y `provisionCompany` ya exigen las
  dependencias; nada que cambiar.
- Quitar Almacén avanzado: se congela (ADR 0109, sección 6). Se agrega
  su función de trabajo abierto, que avisa de traslados en camino,
  empaques empezados, olas abiertas, tareas de acomodo y de reposición
  sin terminar y conteos generados sin aplicar. Nada se cancela.
- Quitar Analítica: no tiene trabajo abierto.
- Quitar Producción con Calidad activa: deja de rechazarse; el aviso de
  trabajo abierto de Producción ya cuenta las verificaciones abiertas.
- Sembrado de desarrollo y scripts (`seed-dev`, `test-company`,
  `load-test`): agregan los módulos nuevos a lo que conceden, para que
  la cuenta demo siga viendo todo.

### 3.8 API, permisos y seguridad

| Punto | Estado | Acción |
| --- | --- | --- |
| Rutas y capacidades de la API | Ninguna es avanzada ni de indicadores | Ninguna. Se agrega una prueba que lo fije |
| Derechos y dependencias | Los calcula el estado efectivo en cada lectura | Sin cambio |
| Módulo inactivo, lecturas | Con derecho vencido: lectura y exportación. Nunca contratado: nada | Sin cambio, salvo D-6 para Analítica |
| Módulo inactivo, escrituras | Rechazadas por prefijo | Se suman los puntos de creación de 3.3 |
| Uso indirecto por otro módulo | Los ganchos avanzados dentro de recepciones, entradas, producción y verificación | Dormidos por el ajuste efectivo; prueba por cada gancho |
| Terminal con PIN y soporte | Listas con nombres de permisos | Se actualizan los nombres; mismas reglas |
| Aislamiento entre empresas | Sin cambio de consultas | Prueba de dos empresas con módulos distintos, ya existente, ampliada |

Todo lo de esta sección toca permisos: lleva revisor independiente antes
de unir.

## 4. Persistencia y migraciones

| Tema | ¿Necesario en MOD-C1? | Detalle |
| --- | --- | --- |
| Cambio de esquema | **No** | Ninguna tabla, columna, índice ni `CHECK` |
| Derechos de los módulos nuevos | **Sí**, una migración de expansión | Inserta en `entitlement` una fila `MODULE` `warehouse` y otra `analytics` por cada empresa con fila `MODULE` `inventory`, con la misma vigencia y la misma suscripción. Solo inserta, y solo si no existe |
| Relaciones entre tablas | No | — |
| Consultas | Sin cambios de forma | Solo se agregan comprobaciones de módulo |
| Integridad referencial | Sin cambio | — |
| Datos históricos | No se tocan | Verificaciones, traslados, olas, tarimas y programas se leen igual |
| Ajustes guardados | No se tocan | Las claves no cambian; cambia cómo se leen sin el módulo |
| `plan_module_price` | No | Nada lo usa |
| Ubicaciones de sistema sin nivel (E-55) | Se propone posponer | Exige relajar `location_general_check` |
| Dueño de las tablas en `scripts/data-model.mjs` | Posponer a MOD-C2 | Documental |
| Mover columnas de criterio de `quality_inspection` | Nunca | P-7 |

La migración copia derechos; por eso se escribe y se revisa después de
ver la salida de la consulta (sección 5) y con la regla confirmada por
el fundador.

## 5. Compatibilidad con empresas existentes

### 5.1 Qué se sabe

- Base local de desarrollo (consulta de solo lectura, 2026-12-05): una
  empresa, con los cuatro módulos sin fecha de fin. No hay filas en las
  tablas de planes ni suscripciones.
- Servidor (consultado por el fundador el 2026-12-06, resultado en
  `consulta-empresas.md`): una sola empresa, no demostración, sin
  suscripción, con Inventario, Compras, Producción y Calidad vigentes
  hasta el 2026-12-11 y uso cero en todo, incluido lo que pasa a Almacén
  avanzado y Analítica. La segunda consulta salió vacía: ninguna empresa
  tiene un módulo vigente con su dependencia vencida. Ese servidor es de
  pruebas y no tiene clientes (2026-12-01).

### 5.2 Quién podría verse afectado

| # | Empresa con… | Qué pasa con MOD-C1 | ¿Cambia algo para ella? |
| --- | --- | --- | --- |
| 1 | Inventario vigente | Recibe Almacén avanzado y Analítica con la misma vigencia | No: conserva todo lo que usa |
| 2 | Inventario vencido | Recibe los dos, igual de vencidos | No: sigue en solo lectura |
| 3 | Calidad vigente y Producción vencida, quitada o nunca contratada | Hoy Calidad está en solo lectura; **volvería a operar** | Sí: gana uso sin contratar nada. Decisión D-9 |
| 4 | Calidad y Producción vigentes, Producción vence antes | Al vencer Producción, Calidad seguiría operando | Sí, a futuro. Decisión D-9 |
| 5 | Calidad y Producción vigentes con la misma vigencia | Nada | No |
| 6 | Demostración | Recibe los dos (tiene Inventario) | No |
| 7 | Sin plan | Nada | No |
| 8 | Modos avanzados encendidos | Los conserva porque recibe Almacén avanzado | No |
| 9 | Llaves de la API | Ninguna capacidad es avanzada | No |
| 10 | Correos de avisos en cola al desplegar | Uno con un permiso renombrado no saldría | Mínimo; el aviso en la app ya existe |

### 5.3 Qué hay que ejecutar antes de implementar

1. La primera consulta de `consulta-empresas.md`: una fila por empresa
   con sus módulos y vigencias. Dice cuántas empresas reciben los dos
   módulos y con qué vigencia.
2. La segunda consulta del mismo documento: las filas con
   `modulo = quality` y `dependencia = production` son exactamente los
   casos 3 y 4.

Las dos son de solo lectura y no devuelven nombres, correos, productos
ni cantidades. La salida se resume por caso y por número de empresas,
sin identificar a ninguna.

### 5.4 Lo que este plan no hace

No asigna módulos, no cambia vigencias, no toca suscripciones y no borra
ni reescribe nada. La migración de la sección 4 se propone, no se creó.

## 6. Archivos y componentes potencialmente afectados

Ninguno cambia de carpeta.

| Paso | Archivos |
| --- | --- |
| Llave de módulo | `src/platform/billing/guard.ts`, `src/platform/settings/settings.ts`, `src/platform/entitlements` (solo si falta algo para leer dentro de una transacción) |
| Contratos y registro | `src/modules/warehouse/{contract,index}.ts` y `src/modules/analytics/{contract,index}.ts` (nuevos); `src/modules/quality/contract.ts`; `src/modules/registry/index.ts`, `open-work.ts`, `rounds.ts` |
| Permisos | `docs/MATRIZ_ROLES_PERMISOS.md`; `src/platform/authorization/catalog.ts`, `policy.ts`; cada servicio y pantalla que nombra los catorce permisos |
| Almacén avanzado | `src/modules/inventory/settings.ts` y los servicios de la tabla 3.3; `src/platform/locations/{facilities,hierarchy}.ts`; `src/platform/authorization/team.ts`; pantallas y enlaces de `ubicaciones`, `configuracion/almacenes`, `inventario/{sin-acomodar,tarimas,reposicion,reubicaciones}`, `pedidos/{olas,[id]/empaque}`, `conteos/programas`, `movimientos/traslados`, `tareas/olas`; guía inicial (`setup-rules.ts`, `setup-guide.tsx`) |
| Analítica | `inventory/{indicators,count-accuracy,exports}.ts`, `production/indicators.ts`, `quality/indicators.ts`; las cuatro pantallas de indicadores y sus enlaces |
| Calidad | `quality/{contract,inspections,indicators,deactivation}.ts`; `production` (implementación del puerto, si D-2 A); `src/modules/registry` (entrega del puerto); pantallas de `calidad`, `inventario/[id]/inspeccion`; menú si D-7 |
| Producción sin Almacén avanzado | `platform/locations` (función nueva junto a `staging.ts`); `production/{orders,recipe-area,requests,rework,make-to-order}.ts` |
| Derechos | Una migración nueva; `scripts/{seed-dev,test-company,load-test}.mts` |
| Sitio y términos (si D-5) | `(sitio)/{page,precios,funciones,terminos}`, `content.ts`, `legal/documents.ts` |
| Pruebas | Sección 9 |
| Documentos | `dependencias.md`, `excepciones.md`, `etapas.md`, `migracion.md`, `consulta-empresas.md`, ADR 0109, `docs/arquitectura/modulos/{quality,registry}.md` y dos nuevos, manuales por rol, `agregar-un-modulo.md`, `CHANGELOG.md`, `AGENTS.md`, `MEMORY.md` |

## 7. Matriz de dependencias

| Módulo | Depende hoy de | Depende, objetivo | Integra hoy | Integra, objetivo |
| --- | --- | --- | --- | --- |
| Inventario | — | — | Producción | Producción |
| Almacén avanzado | (no existe) | Inventario | — | Por decidir (D-4) |
| Analítica | (no existe) | Inventario | — | Por decidir (D-4) |
| Compras | Inventario | Inventario | Calidad | Calidad |
| Producción | Inventario | Inventario | Calidad | Calidad |
| Calidad | **Producción** (y por ella Inventario) | **Inventario** | Compras | Producción, Compras |

En el objetivo ningún módulo opcional depende de otro opcional, no hay
ciclos posibles (todas las flechas van a la base) y no hay
incompatibilidades.

## 8. Matriz de combinaciones

Inventario es obligatorio; los otros cinco son libres: 32 combinaciones,
más «solo núcleo» (empresa sin plan). Hoy, con cuatro módulos, hay seis
válidas. AA = Almacén avanzado, An = Analítica, Co = Compras, Pr =
Producción, Ca = Calidad.

| # | AA | An | Co | Pr | Ca | Hoy | Validación |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | Válida | Recorrido |
| 2 | | | x | | | Válida | Recorrido |
| 3 | | | | x | | Válida | Recorrido |
| 4 | | | x | x | | Válida | Barrido |
| 5 | | | | x | x | Válida | Recorrido |
| 6 | | | x | x | x | Válida | Barrido |
| 7 | | | | | x | **Rechazada** | Recorrido (Calidad sola) |
| 8 | | | x | | x | **Rechazada** | Recorrido (Calidad con Compras) |
| 9 | x | | | | | No existe | Recorrido |
| 10 | | x | | | | No existe | Recorrido |
| 11 | x | x | | | | No existe | Recorrido |
| 12 a 31 | | | | | | No existen | Barrido: las otras veinte con AA o An |
| 32 | x | x | x | x | x | No existe | Recorrido (todo) |

- **Barrido** (las 32, generado desde el registro por
  `validCombinations`): cada servicio de un módulo que falta rechaza;
  cada combinación ofrece solo lo que contrató; sus recorridos corren y
  `reconcileStock` y `reconcileValue` quedan vacíos.
- **Recorrido completo** (diez, más «solo núcleo»): el flujo de punta a
  punta de esa combinación, con lo que debe y lo que no debe ofrecer.
- **Inválidas**: cualquier conjunto sin Inventario; activar y asignar
  plan lo rechazan.
- **Casos de vigencia**, sobre combinaciones válidas: un módulo vigente
  con Inventario vencido queda en solo lectura; Calidad vigente con
  Producción vencida opera.

## 9. Plan de pruebas

Todas contra MySQL real, con los servicios reales; ninguna base se
sustituye por una simulación. Ninguna prueba se elimina ni se debilita.
Donde una prueba afirma una regla que cambia, se sustituye su afirmación
por la regla nueva y se agregan los casos que la rodean.

Se mantienen separados el barrido de las 32 combinaciones, los diez
recorridos completos y las pruebas de concurrencia, permisos,
persistencia y aislamiento: cada grupo responde a una pregunta distinta y
ninguno sustituye a otro. El detalle por grupo está en el ADR 0110,
sección 10 (10.1 a 10.6), que manda sobre esta tabla.

### 9.1 En MOD-C1

| Área | Qué se prueba | Dónde |
| --- | --- | --- |
| Registro | Seis ids; dependencias y dependientes; cada permiso tiene exactamente un dueño; relaciones iguales a `dependencias.md` | `registry.int.test.ts`, `contracts.int.test.ts` |
| Combinaciones | Las 32, y que hoy inválidas pasen a válidas solo las dos de Calidad | `combinations.int.test.ts`, `dependencies.int.test.ts` |
| Activación | Calidad se activa sin Producción; Producción se quita con Calidad activa; nada se activa sin Inventario | `lifecycle.int.test.ts`, `production-roles.int.test.ts`, `tests/quality/module-guard.int.test.ts` |
| Dependencias transitivas | Inventario vence y los cinco quedan en solo lectura; renovar los devuelve | `dependencies.int.test.ts`, `processes.int.test.ts` |
| Almacén avanzado independiente | Sin el módulo: cada punto de creación rechaza; cada gancho queda dormido aunque el ajuste esté guardado en «encendido»; los embarques salen aunque el modo de empaque esté guardado | Nuevo, por función |
| Congelar | Con el derecho vencido y trabajo a medias: se recibe un traslado en camino, se termina un empaque, se entrega un acomodo, se aplica un conteo generado; no se crea nada nuevo; un ajuste avanzado se puede apagar y no encender | Nuevo |
| Analítica independiente | Sin el módulo no hay indicadores ni archivo; con él, las mismas cifras que hoy; los bloques por zona solo con Almacén avanzado; el resumen del día no cambia | `indicators`, `dashboards`, `tests/production` y `tests/quality` de indicadores |
| Calidad sin Producción | Planes y defectos; verificar lo devuelto y «otro»; liberar cuarentena; no se ofrece «lo producido»; saldos y valor cuadran | Nuevo en `tests/quality` |
| Calidad con Producción | Todo lo de hoy, sin cambio | `tests/quality/inspections.int.test.ts` |
| Calidad con Compras y sin Producción | Verificar con plan lo recibido | Nuevo |
| Producción sin Calidad | Verificación básica, sin cambio | Existente |
| Producción sin Almacén avanzado | Crear, liberar, reportar y cerrar una orden en el área de sistema, sin crear ubicaciones a mano; dos órdenes a la vez crean una sola área | Nuevo; `lock-order.int.test.ts` |
| Empresas existentes | Con datos de la forma que muestre la consulta: antes y después de la migración, mismas filas y mismas operaciones disponibles; correrla dos veces no duplica | Nuevo |
| Código anterior con derechos nuevos | La versión anterior ignora los derechos `warehouse` y `analytics` | Existente de MOD-D1, ampliada |
| API | Ninguna capacidad ni ruta es avanzada ni de indicadores; una llave no gana nada con los módulos nuevos | `tests/modularity/api.int.test.ts` |
| Permisos | Por rol y combinación; terminal con PIN y soporte con los nombres nuevos; la matriz y el catálogo coinciden | `permissions.int.test.ts`, `catalog.test.ts`, `policy.test.ts` |
| Aislamiento | Dos empresas con módulos distintos, creadas a la vez | `isolation.int.test.ts` |
| Arquitectura | Sin excepciones nuevas (si D-2 A); rutas con dueño; línea base regenerada solo por los catorce permisos | `architecture.int.test.ts`, `baseline.int.test.ts`, `routes.ts` |
| Históricos | Verificaciones, traslados, olas y tarimas anteriores se leen igual con y sin el módulo en solo lectura | Nuevo |
| Comprobación dentro de la transacción | Con la memoria del estado vieja, con espera de candados y con un vencimiento durante la espera, cada punto rechaza sin escribir; contra una baja simultánea no hay interbloqueos (ADR 0110, 3.6 y 10.3) | Nuevo, por punto |
| Puerto de Calidad | Sin importaciones; sin lecturas de tablas de Producción, también por relación o SQL directo (detector ampliado y registro de consultas en ejecución); implementación vacía; multiempresa; aviso dentro de la transacción; sin filtraciones ni escrituras (ADR 0110, sección 4) | `architecture.int.test.ts` ampliada; nuevo en `tests/quality` |
| Términos | La versión de `LEGAL_DOCUMENTS.terms` no cambia (D-5b) | Nuevo |

### 9.2 Después

| Qué | Etapa |
| --- | --- |
| Que `src/modules/warehouse` y `analytics` no importen el motor de Inventario; frontera Inventario–Calidad | MOD-C2 |
| Que el núcleo no nombre módulos ni lea sus tablas | MOD-B2 |
| Recorridos en navegador de las 32 combinaciones, `verify:ui` y `verify:a11y` por combinación, manuales | MOD-D2 |

### 9.3 Costo en CI

El barrido pasa de 6 a 32 combinaciones. Esa prueba tardó 5.4 s y 8.6 s
en las dos últimas corridas, así que se esperan del orden de 30 a 50 s
más. El límite del trabajo ya es de 40 minutos. Si la corrida se acerca
a 35, se presenta una propuesta antes de cambiar nada.

## 10. Orden de ejecución propuesto

Un commit por paso, cada uno con `npm run check` y `npm run build` en
verde, y CI al final de cada grupo.

| Paso | Qué | Depende de | Revisor independiente |
| --- | --- | --- | --- |
| C1-0 | ADR del paso con el flujo y las decisiones tomadas: **escrito, ADR 0110** | Aprobación del plan | — |
| C1-1 | Llave de módulo y ajuste efectivo, sin usarlos todavía | D-1 | Sí (permisos) |
| C1-2 | Contratos `warehouse` y `analytics`, permisos nuevos, matriz, línea base, sembrados | D-3, D-4 | Sí (permisos) |
| C1-3 | Migración de derechos y su prueba | Consulta ejecutada; C1-2 | Sí |
| C1-4 | Llave en los puntos de creación y ajustes avanzados; trabajo abierto; rondas | C1-1, C1-2 | Sí (existencias) |
| C1-5 | Indicadores detrás de Analítica | C1-2 | Sí (permisos) |
| C1-6 | Área de producción de sistema | C1-4 | Sí (candados) |
| C1-7 | Calidad independiente: puerto o excepciones, contrato, pantallas, pruebas | D-2, D-7 | Sí |
| C1-8 | Sitio y términos | D-5 | — |
| C1-9 | Documentación, manuales e informe de la etapa | Todo | — |

C1-3 va antes que C1-4 a propósito: primero las empresas existentes
tienen el derecho y después empieza a exigirse. Así ningún estado
intermedio le quita nada a nadie.

## 11. Riesgos y reversión

| Riesgo | Tipo | Cómo se contiene | Reversión |
| --- | --- | --- | --- |
| Una empresa pierde una función avanzada que usa | Empresas | Derecho adquirido; migración antes que la exigencia; prueba de antes y después | `volver`: el código anterior no exige el módulo |
| Trabajo avanzado a medias queda atorado al quitar el módulo | Técnico | La llave va solo en los puntos de creación; los permisos de terminar se quedan en Inventario; prueba de «congelar» | Revertir el código |
| Un modo avanzado guardado sigue actuando sin el módulo | Técnico | Ajuste efectivo; prueba por gancho y la de embarques | Revertir el código |
| Un permiso renombrado se queda sin dueño o un rol lo pierde | Seguridad | `catalog.test.ts` contra la matriz; prueba de permisos por rol y combinación; revisor | Revertir el commit de permisos |
| Una pantalla o acción queda alcanzable sin su módulo | Seguridad | La comprobación está en el servicio; prueba que llama cada servicio sin el módulo | Revertir |
| Interbloqueo al crear el área de producción | Técnico | Mismo orden que «Preparación»; prueba de carrera | Revertir; el área creada queda como una ubicación normal |
| La migración copia mal una vigencia | Migración | Solo inserta; se prueba con datos de la forma real; respaldo verificado antes de migrar | Las filas nuevas se dejan vencer o el código anterior las ignora; no se borra nada |
| Calidad vuelve a operar para quien no tiene Producción vigente | Comercial | Se mide antes con la segunda consulta; decisión D-9 | Revertir el contrato |
| El sitio promete algo distinto a lo que el sistema permite | Comercial | Decisión D-5 en el mismo paso que el contrato | Revertir |
| Analítica vencida sigue mostrando todo | Comercial | Decisión D-6 | — |
| El código anterior falla con derechos de módulos que no conoce | Compatibilidad | Prueba ya existente, ampliada a los dos ids | — |
| Correos en cola con nombres viejos | Compatibilidad | Se documenta; no se traduce | — |
| El puerto de Calidad se rehace en MOD-C2 | Técnico | Se diseña con la forma que tendrá en Inventario | — |
| La suite crece y CI se alarga | Operación | Medir en cada grupo de pasos | — |

Nada de MOD-C1 es irreversible. Lo único que permanece tras revertir son
filas de derechos que el código anterior ignora y, si alguna empresa ya
produjo, un área «Producción» que es una ubicación normal.

## 12. Criterios de aceptación de MOD-C1

1. El registro tiene seis módulos y arranca; las relaciones del código
   son las de `dependencias.md`.
2. Las 32 combinaciones pasan el barrido y los diez recorridos, con
   saldos y valor cuadrados.
3. Una empresa con solo Inventario no ve ni alcanza nada avanzado ni
   ningún indicador, por pantalla ni por acción directa.
4. Una empresa con Inventario y Producción produce de principio a fin
   sin crear ubicaciones.
5. Una empresa con Inventario y Calidad verifica lo devuelto y «otro»;
   con Compras, además lo recibido.
6. Una empresa que pierde Almacén avanzado termina todo lo que tenía
   empezado y no empieza nada nuevo.
7. Ninguna empresa existente pierde una función: antes y después de la
   migración, mismas filas y mismas operaciones disponibles.
8. La matriz aprobada, el catálogo y los manuales coinciden.
9. La prueba de arquitectura queda sin excepciones nuevas (D-2 aprobada:
   puerto, sin excepciones); E-44 deja de existir y E-52 se resuelve. Las
   pruebas del puerto (ADR 0110, sección 4) pasan, incluida la de
   ejecución: con el puerto vacío, Calidad no ejecuta ninguna sentencia
   sobre tablas de Producción.
10. Cada punto de la segunda llave vuelve a comprobar el módulo dentro
    de su transacción de escritura, y sus pruebas con la memoria vieja y
    con espera de candados pasan.
11. La versión de los términos es la misma que antes de MOD-C1 (D-5b).
12. Ninguna prueba existente se eliminó ni se debilitó; las que cambian
    afirman la regla nueva y están listadas en el informe.
13. Ningún archivo cambió de carpeta.
14. `npm run check`, `npm run build` y CI en verde sobre el commit final.
15. Revisor independiente sin hallazgos abiertos en permisos, existencias
    y candados.

## 13. Decisiones que requieren aprobación

Resueltas por el fundador el 2026-12-05: D-1, D-2, D-3, D-4, D-5 (solo el
sitio), D-6, D-7, D-8, D-11 y D-12, cada una como su recomendación, con
las precisiones de la columna «Resolución». D-5b quedó resuelta el mismo
día, al revisar el ADR 0110. D-13 y las condiciones de D-10 quedaron
fijadas con la autorización de implementación (2026-12-07). El
2026-12-08 el fundador dio por resuelta D-9 y precisó el alcance de D-10.
No queda ninguna decisión pendiente.

| # | Resolución (2026-12-05) |
| --- | --- |
| D-1 | Aprobada: solo la segunda llave (comprobación explícita, uso en los puntos de creación, ajuste efectivo, volver al valor por omisión sin el módulo). Nada más de MOD-B2 |
| D-2 | Aprobada: puerto del origen producido que elimine de verdad las importaciones y las lecturas de tablas; pensado para que MOD-C2 lo traslade a Inventario; sin excepciones arquitectónicas |
| D-3 | Aprobada la matriz de 3.2 con sus nombres |
| D-4 | Aprobada: Almacén avanzado integra con Compras, Producción y Calidad. Analítica no declara integraciones en MOD-C1 |
| D-5 | Aprobada para el sitio: corregir las afirmaciones falsas sobre Calidad y Producción, sin precios ni promesas sobre los módulos nuevos. **No forzar una nueva aceptación de términos**: se comprobó el mecanismo (ADR 0110, sección 8) y la decisión sobre los términos es D-5b |
| D-5b | Aprobada la recomendación: los términos no cambian en MOD-C1. Se mantiene la versión vigente, no hay nueva aceptación general y el PIN de las terminales sigue igual. Se corrigen el sitio y la calculadora. La actualización de los términos queda para una revisión comercial y legal posterior, cuando se definan los módulos y sus precios |
| D-6 | Aprobada: Analítica vencida deja de verse (pantallas, consultas y exportaciones); sin borrar datos; vuelve al renovar |
| D-7 | Aprobada: sección «Calidad» en el menú, condicionada a su módulo y su permiso |
| D-8 | Aprobada: posponer; sin cambios de esquema ni de `CHECK` |
| D-9 | **Resuelta el 2026-12-08.** Las consultas del 2026-12-06 no encontraron empresas reales con Calidad vigente y Producción no vigente; la única empresa encontrada es de pruebas en AWS. No aplica ninguna medida |
| D-10 | **Condiciones fijadas el 2026-12-07 y alcance precisado el 2026-12-08:** migración que solo inserta, idempotente, que copia la vigencia y la suscripción de Inventario, sin actualizar ni borrar y sin cambiar planes ni precios. Asigna Almacén avanzado y Analítica solo a las empresas que existan al ejecutarla con autorización (hoy, la empresa de pruebas de AWS); **no es una regla automática para clientes futuros**, que reciben solo los módulos que se les contraten. Cada ejecución sobre datos persistentes requiere su propia autorización, con el SQL exacto, las empresas afectadas y el resultado esperado |
| D-11 | Aprobada: precios fuera de MOD-C1 |
| D-12 | Aprobada: conservar `inventory.dashboard.read`; O-9 como observación independiente |
| D-13 | **Aprobada el 2026-12-07** (alternativa A). Sin Almacén avanzado, cancelar un traslado en borrador se comprueba con `inventory.facility_transfer.resolve`: los mismos roles, solo esa operación sobre ese traslado, con su rastro, sin movimientos ni borrados y sin operaciones nuevas |

Tabla original, como se presentó:

| # | Decisión | Opciones | Recomendación |
| --- | --- | --- | --- |
| D-1 | La llave de módulo es de MOD-B2 y MOD-C1 la necesita | A: traer a MOD-C1 solo esa pieza. B: hacer antes MOD-B2 | A. Son dos funciones y sus pruebas; el resto de MOD-B2 no hace falta |
| D-2 | Calidad importa y lee a Producción; el puerto es de MOD-C2 | A: hacer en MOD-C1 el puerto del origen «producido». B: registrar excepciones nuevas hasta MOD-C2 | A. Con B el contrato diría «independiente» mientras el código sigue atado, y la regla del proyecto es no agregar excepciones para que una prueba pase |
| D-3 | Cambios a la matriz de permisos | La tabla de 3.2: nueve permisos pasan a `warehouse.*`, cinco a `analytics.*` y seis se quedan en `inventory.*` con la llave en su punto de creación | Aprobar la tabla o corregir nombres |
| D-4 | Declarar en los contratos las integraciones de Almacén avanzado y de Analítica | A: declararlas. B: dejarlas sin declarar hasta MOD-C2 | A para Almacén avanzado con Compras, Producción y Calidad; B para Analítica, que en MOD-C1 no integra por registro |
| D-5 | Sitio público, calculadora y términos | A: actualizarlos en MOD-C1 (Calidad sin Producción; mención de los módulos nuevos sin precio). B: no tocarlos hasta decidir precios | A solo para lo de Calidad, porque el sitio diría algo falso; los módulos nuevos, cuando haya precio. Implica versión nueva de los términos y que todas las cuentas acepten de nuevo |
| D-6 | Analítica con el derecho vencido | A: como cualquier módulo, queda en solo lectura (y se sigue viendo todo). B: un módulo puede declarar que vencido no se ve | B. Con A, Analítica no se puede dejar de pagar en la práctica. B toca el guard: revisor |
| D-7 | Entrada a Calidad sin Producción | A: sección «Calidad» en el menú. B: enlace desde Inventario | A: es de uso diario para quien inspecciona |
| D-8 | Ubicaciones de sistema sin nivel (E-55) | A: posponer; el área de sistema nace con nivel, como «Preparación». B: relajar el `CHECK` en MOD-C1 | A. No hace falta cambiar el esquema |
| D-9 | Empresas con Calidad vigente y Producción no vigente | A: aceptarlo, es el modelo nuevo. B: revisar cada caso con la salida de la consulta antes de desplegar | B, y decidir con los números a la vista |
| D-10 | Regla de la migración de derechos | Confirmar: misma vigencia y suscripción que Inventario, para toda empresa con Inventario, incluidas las vencidas y las demostraciones | Confirmar después de ver la consulta |
| D-11 | Precios de los módulos nuevos | Fuera de MOD-C1 | Sin precio en `PLAN_TIERS` hasta que se decida |
| D-12 | `inventory.dashboard.read` (observación O-9) | A: dejarlo. B: retirarlo en un paso propio | A en MOD-C1; es un defecto ajeno a la reorganización |

Además, antes de implementar: ejecutar las dos consultas de
`consulta-empresas.md` y compartir la salida.

## 14. Reglas de calidad que rigen la implementación

- Sin comentarios que describan qué hace el código. El comportamiento se
  conoce leyendo la implementación y con pruebas. Un comentario
  descriptivo obsoleto que se encuentre en un archivo que se cambia se
  quita; se conservan títulos breves y advertencias técnicas necesarias.
- Sin abstracciones que no hagan falta, sin lógica duplicada, sin
  dependencias ocultas y sin compatibilidad ficticia.
- Ninguna prueba se debilita ni se desactiva; ninguna validación se
  apaga; ninguna excepción de arquitectura se agrega para justificar un
  acoplamiento nuevo.
- Pruebas de integración contra MySQL real para derechos, persistencia y
  aislamiento.
- Un defecto ajeno que aparezca se registra en `defectos.md` y se
  consulta; no se corrige dentro de la reorganización.
- Nada comercial cambia sin autorización: derechos, vigencias, precios,
  planes.
- Lo que toca permisos, existencias o candados lo lee un revisor
  independiente antes de unir.

## 15. Lo que no se verificó

- El servidor: no se consultó. Las cifras de empresas afectadas son
  desconocidas hasta que el fundador ejecute las consultas.
- Ninguna pantalla en navegador: el inventario salió de leer el código.
- El costo real del barrido de 32 combinaciones: es una estimación.
- El diseño del puerto de Calidad y de la llave de módulo no se probó:
  son propuestas que el ADR del paso debe detallar antes de programar.
- Que no haya otros usos de los catorce permisos en lugares que la
  búsqueda no alcanza (textos armados en tiempo de ejecución). La
  prueba de permisos por rol y combinación los detectaría.
