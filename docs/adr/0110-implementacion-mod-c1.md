# 0110 · Implementación de MOD-C1: separación lógica de módulos

- Estado: **implementado y cerrado** en la rama `Reacomodo` (implementado
  el 2026-12-07; cierre formal autorizado por el fundador el 2026-12-10,
  commit de referencia `1d476f4`, CI 48102464766 en verde).
  Las decisiones D-1 a D-8, D-11 y D-12 las aprobó el fundador el
  2026-12-05; ese mismo día revisó este ADR y resolvió D-5b (los términos
  no cambian en MOD-C1, sección 8). El 2026-12-07 autorizó la
  implementación, aprobó D-13 y fijó las condiciones de D-10; el
  2026-12-08 dio por resuelta D-9 y precisó el alcance de D-10 (sección
  13). Ya no queda ninguna decisión pendiente en este ADR. La migración
  de derechos está escrita y **no se ejecutó** sobre datos de empresas: su
  ejecución pide una autorización aparte (sección 14) y desde el
  2026-12-10 exige `--personal` (punto 19). El despliegue también pide
  autorización aparte y se coordina con la migración.
- Fecha: 2026-12-05
- Relacionados: ADR 0109 (arquitectura modular), ADR 0008 (modelo
  comercial), ADR 0024 (despliegue), ADR 0026 (aceptación de documentos),
  ADR 0074 (orden de candados), ADR 0091 (verificación de Calidad), ADR
  0094 (pedido a producción).
- Plan: `docs/arquitectura/modularidad/plan-mod-c1.md`.

## Contexto

MOD-C1 es la separación lógica: seis módulos que se contratan por
separado, con sus dependencias reales, y una empresa que solo puede usar
lo que tiene. El plan técnico se escribió leyendo el código (commit
`6e1bed8`) y encontró que MOD-C1 necesita dos piezas que la estrategia
ponía en otras etapas: la segunda llave de módulo (MOD-B2) y el puerto del
origen «producido» de la verificación (MOD-C2). El fundador aprobó
traerlas a MOD-C1 con alcance limitado.

Este ADR fija cómo se implementa. No cambia el alcance aprobado ni
adelanta MOD-C2, MOD-B2 o MOD-D2.

## Decisión

### 1. Contratos

| Módulo | Id | `dependsOn` | `integratesWith` | Disponible |
| --- | --- | --- | --- | --- |
| Inventario | `inventory` | — | `production` | Sí, base |
| Almacén avanzado | `warehouse` | `inventory` | `purchasing`, `production`, `quality` | Sí |
| Analítica | `analytics` | `inventory` | — | Sí |
| Compras | `purchasing` | `inventory` | `quality`, `warehouse` | Sí |
| Producción | `production` | `inventory` | `quality`, `warehouse` | Sí |
| Calidad | `quality` | `inventory` | `production`, `purchasing`, `warehouse` | Sí |

- El registro exige que una integración la declaren los dos lados
  (`registry.ts:119-125`). Por eso Compras, Producción y Calidad agregan
  `warehouse`, y Calidad agrega `production` en el mismo cambio en que deja
  de depender de Producción. Sin eso la aplicación no arranca.
- Analítica no declara integraciones (D-4).
- Orden de registro: `inventory`, `warehouse`, `analytics`, `purchasing`,
  `production`, `quality`.
- Cada módulo nuevo vive en `src/modules/<id>/` con dos archivos:
  `contract.ts` e `index.ts`. Es crear, no mover. Ningún archivo existente
  cambia de carpeta.
- Ninguna relación entre módulos opcionales es obligatoria, todas las
  flechas van a la base y no hay incompatibilidades. El registro ya
  rechaza ciclos, dependencias desconocidas e integraciones no
  correspondidas; no se le agrega ninguna regla.

### 2. Permisos y sus dueños

La matriz de la sección 3.2 del plan, aprobada con sus nombres (D-3):

| Permiso hoy | Permiso nuevo | Dueño |
| --- | --- | --- |
| `inventory.location.create` | `warehouse.location.create` | Almacén avanzado |
| `inventory.facility.reactivate` | `warehouse.facility.reactivate` | Almacén avanzado |
| `inventory.facility_transfer.read` | `warehouse.facility_transfer.read` | Almacén avanzado |
| `inventory.facility_transfer.export` | `warehouse.facility_transfer.export` | Almacén avanzado |
| `inventory.facility_transfer.create` | `warehouse.facility_transfer.create` | Almacén avanzado |
| `inventory.facility_transfer.send` | `warehouse.facility_transfer.send` | Almacén avanzado |
| `inventory.count_program.read` | `warehouse.count_program.read` | Almacén avanzado |
| `inventory.count_program.manage` | `warehouse.count_program.manage` | Almacén avanzado |
| `inventory.slotting.read` | `warehouse.slotting.read` | Almacén avanzado |
| `inventory.kpi.read` | `analytics.inventory.read` | Analítica |
| `inventory.worker_performance.read` | `analytics.performance.read` | Analítica |
| `inventory.count_accuracy.read` | `analytics.count_accuracy.read` | Analítica |
| `production.kpi.read` | `analytics.production.read` | Analítica |
| `quality.kpi.read` | `analytics.quality.read` | Analítica |

Se quedan en Inventario, porque también terminan algo empezado o los usa
la base: `inventory.facility_transfer.receive`,
`inventory.facility_transfer.resolve`, `inventory.outbound.pack`,
`inventory.location.archive`, `inventory.location.update` e
`inventory.location.read`.

Reglas:

- Los roles que tienen cada permiso no cambian. El titular los tiene
  todos. Gerencia conserva todas las lecturas y exportaciones.
- La matriz aprobada `docs/MATRIZ_ROLES_PERMISOS.md` y
  `src/platform/authorization/catalog.ts` cambian en el mismo commit
  (`catalog.test.ts` falla si no coinciden).
- También cambian los nombres en `policy.ts` (listas de terminal y de
  soporte: `TERMINAL_DESK_ONLY`, `TERMINAL_EXPORT_KEEP`, `SUPPORT_NEVER`),
  en la fuente de búsqueda de traslados, en los avisos de traslados y en
  los manuales por rol.
- La línea base de MOD-D1 (`tests/modularity/baseline/*.txt`) falla
  porque desaparecen catorce nombres. Se regenera en el mismo commit; la
  aprobación de D-3 es el respaldo de esa baja.
- No se traducen nombres viejos. El único lugar de la base donde puede
  haber uno es `notification_email.requirement` de correos de avisos en
  cola al desplegar: ese correo queda sin enviar y el aviso dentro de la
  app ya se entregó.
- Los roles ligados a un módulo (`ROLE_MODULE`) no cambian. El Encargado
  de producción y el Inspector conservan su indicador, ahora con prefijo
  `analytics.*`: lo ven si la empresa tiene Analítica en uso.

### 3. Segunda llave de módulo y ajuste efectivo (D-1)

Solo estas cuatro piezas. El resto de MOD-B2 no se toca.

**3.1 Comprobación explícita de un módulo, en dos tiempos.** Dos
funciones nuevas del guard (`platform/billing/guard.ts`), junto a
`assertModulePermission`, que lanzan `ForbiddenError` con los códigos y
mensajes que ya existen (`module_not_contracted`, `module_read_only`):

| Función | Cuándo | Qué lee | Para qué |
| --- | --- | --- | --- |
| `assertModuleInUse(organizationId, moduleId)` | Antes de abrir la transacción, junto al permiso | `getEntitlements` (memoria del proceso de hasta 15 s, `ENTITLEMENT_CACHE_MS`) | Rechazar pronto, sin tomar candados, con el mensaje correcto. **No decide**: puede ver un estado viejo |
| `assertModuleInUseWithin(tx, organizationId, moduleId)` | Dentro de la transacción de escritura, después del último candado de la operación y antes de su primera escritura | `readModuleStates(tx, organizationId)`, con el cliente de esa transacción | **Decide.** Si el módulo ya no está activo, lanza y la transacción se revierte entera: no queda nada escrito |

Las pantallas ya tienen `access.hasModule(id)`, que solo decide qué se
pinta. Las reglas de cuándo hace falta la segunda comprobación están en
la sección 3.6.

**3.2 Puntos que llevan la llave** (comparten permiso con la base):

| Función | Permiso que comparte | Archivo |
| --- | --- | --- |
| `switchFacility` hacia un almacén que no es el principal | `inventory.location.read` | `platform/locations/facilities.ts` |
| `moveLocation`, `saveLocationLevels`, `setLocationLimits`; `editLocation` salvo el código de «General» | `inventory.location.update` | `platform/locations/hierarchy.ts` |
| `restoreLocation` | `inventory.location.archive` | `platform/locations/hierarchy.ts` |
| `setMemberScope` cuando limita a zonas | Política de equipo | `platform/authorization/team.ts` |
| `createPendingPutawayTasks` | `inventory.task.create` | `inventory/putaway.ts` |
| `packStock` | `inventory.transfer.create` | `inventory/containers.ts` |
| `startPacking` | `inventory.outbound.pack` | `inventory/packing.ts` |
| `createWave` | `inventory.outbound.release` | `inventory/waves.ts` |
| `saveReplenishmentRule`, `replenishNow` | `inventory.minimum.update`, `inventory.task.create` | `inventory/replenishment.ts` |

Los puntos cuyo permiso pasa a `warehouse.*` ya quedan cubiertos por el
prefijo. Los puntos que terminan algo empezado no llevan llave.

`platform/locations` y `platform/authorization` usan la llave por su id
(`"warehouse"`). La plataforma no importa módulos: recibe un id, como ya
recibe los de los permisos. Esa mención del id queda anotada para MOD-B2
(aportaciones al núcleo); no es una excepción nueva de importación.

**3.3 Ajuste efectivo.** `readSetting` (`platform/settings/settings.ts`)
devuelve el valor por omisión de un ajuste cuyo módulo no está **activo**,
aunque haya un valor guardado. La firma no cambia en las 87 llamadas:

- `entitlement`, `subscription` y `organization_setting` son tablas de
  empresa (`TENANT_MODELS`), así que el mismo cliente con que se lee el
  ajuste lee también el estado de los módulos de esa empresa. El tipo del
  lector pasa a incluir esas dos tablas; el cliente de empresa y su
  transacción ya las tienen.
- Solo aplica a ajustes de un módulo que **no es la base**. Los de
  Inventario se leen como hoy, también con el plan vencido, para no cambiar
  el comportamiento de ninguna empresa. El registro declara cuál es la base
  junto con el grafo (`declareModuleDependencies` ya recibe el registro, que
  tiene `base`).
- El estado se lee una vez por **transacción** (memoria atada al objeto
  del cliente de la transacción, que vive lo que ella): como mucho dos
  consultas más por transacción que lea un ajuste de un módulo opcional.
  Con un cliente que no es de transacción no se guarda nada y se lee cada
  vez, para que un cliente que vive más que una petición nunca responda
  con un estado viejo.
- Como `readSetting` lee el estado con el cliente de la transacción que
  decide, el ajuste efectivo ya es una comprobación dentro de la
  transacción: un gancho nunca actúa con un modo de un módulo que estaba
  inactivo cuando la transacción leyó el ajuste (sección 3.6).
- Pasan a declarar `module: "warehouse"`, sin cambiar sus claves:
  `inventory.capacity.mode`, `inventory.putaway.mode`,
  `inventory.putaway.preference`, `inventory.containers.mode`,
  `inventory.packing.mode`, `inventory.picking.mode`,
  `inventory.crossdock.mode`, `inventory.replenishment.mode`, los tres
  `inventory.slotting.*` y los tres `inventory.abc.*`.

Consecuencias que se prueban:

- Los ganchos dentro de recepciones, entradas, producción y verificación
  quedan dormidos sin el módulo porque su ajuste se lee apagado.
- `readyStatuses` lee el empaque apagado y los pedidos surtidos se pueden
  despachar; un empaque ya empezado se termina con `inventory.outbound.pack`.
- `releaseCore` lee el cross-docking apagado.
- `checkPlacement`: el modo de capacidad se lee como el de omisión, pero
  **las restricciones de ubicación se siguen respetando** sin el módulo:
  son datos de la empresa y protegen existencias.

**3.4 Volver al valor por omisión sin el módulo.**
`updateOperationSetting` acepta, para un ajuste cuyo módulo no está
activo, solo un cambio al valor por omisión; cualquier otro valor se
rechaza con el mensaje de hoy. `getOperationSettings` muestra esos ajustes
solo si su valor guardado es distinto del de omisión, en solo lectura y con
la acción «Volver al valor por omisión». Así, al recontratar el módulo, no
regresa un modo que la empresa ya no quería.

Dentro de su transacción, `updateOperationSetting` compara lo pedido con
el **valor guardado** (lectura directa de `organization_setting`), no con
el efectivo: con el módulo inactivo `readSetting` ya responde el valor por
omisión, y comparar contra él contestaría «ya estaba» sin borrar el modo
guardado.

**3.5 Rondas y avisos.** Las rondas `inventory.replenishment` e
`inventory.cycle_counts` y los tipos de aviso `inventory.transfer_incoming`
e `inventory.transfer_differences` declaran `module: "warehouse"`. Sus
claves no cambian.

**3.6 Comprobación dentro de la transacción.** Una comprobación anterior a
la transacción no basta, por tres razones comprobadas en el código:

1. `getEntitlements` guarda el estado hasta 15 s por proceso: un módulo
   quitado a mano en otro proceso sigue viéndose activo ese tiempo (E-58).
2. Entre la comprobación y la escritura la operación espera sus candados
   (productos, ubicaciones, documento), y esa espera no tiene tope corto.
3. Un vencimiento por fecha (`validUntil`) puede cumplirse durante esa
   espera.

Regla: **toda operación que crea trabajo o configuración de Almacén
avanzado vuelve a comprobar el módulo dentro de su transacción de
escritura**, con `assertModuleInUseWithin`, después de su último candado y
antes de su primera escritura.

| Operación | Transacción hoy | Dónde va la comprobación |
| --- | --- | --- |
| `moveLocation`, `saveLocationLevels`, `setLocationLimits`, `editLocation` (salvo el código de «General»), `restoreLocation`, `createLocation` | `changeTree`, READ COMMITTED | Dentro de la función que recibe `changeTree`, tras los candados de la rama |
| `createFacility`, `reactivateFacility` | `inFacilities`, READ COMMITTED | Tras `lockAllFacilities` y las ubicaciones |
| `setMemberScope` cuando limita a zonas | `withTeamChange`, REPEATABLE READ | Tras el candado exclusivo de la empresa con que empieza |
| `createPendingPutawayTasks` | Una transacción por lote, READ COMMITTED | En cada lote, tras productos y ubicaciones |
| `packStock` | READ COMMITTED | Tras producto, ubicación y contenedor |
| `startPacking` | `inPacking`, READ COMMITTED | Tras el candado del pedido, antes de leer el ajuste de empaque |
| `createWave` | READ COMMITTED | Tras productos, áreas y pedidos |
| `saveReplenishmentRule` | READ COMMITTED | Tras producto y ubicación |
| `replenishNow` y la ronda `inventory.replenishment` | Una transacción por producto (`replenishFacility`), READ COMMITTED | En cada transacción por producto |
| `createFacilityTransfer`, `addFacilityTransferLine`, `sendFacilityTransfer` | READ COMMITTED | Tras sus candados, antes de escribir |
| `createCountProgram` | READ COMMITTED | Antes de insertar el programa |
| `updateCountProgram`, `generateTodayCounts` y la ronda `inventory.cycle_counts` | READ COMMITTED (`generateFor` bloquea el programa) | Tras el candado del programa |

Por qué alcanza una lectura simple y no hace falta un candado nuevo:

- **El estado que se lee es el último confirmado.** En READ COMMITTED
  cada lectura ve lo confirmado hasta ese momento, aunque la transacción
  haya esperado. `setMemberScope` corre en REPEATABLE READ, pero empieza
  tomando en exclusivo la fila de la empresa: la misma que toman
  `activateModule`, `deactivateModule`, `provisionCompany` y los pagos
  antes de escribir derechos. Ahí las dos operaciones van en fila, y la
  primera lectura normal de la transacción, que fija su vista, ocurre
  después del candado.
- **Lo que queda entre la lectura y la confirmación es un orden válido.**
  Si una baja se confirma en esos milisegundos, el resultado es el mismo
  que si la operación hubiera terminado justo antes de la baja: la baja no
  lee lo que la operación escribe y no cancela trabajo («congelar, no
  amputar»). Lo creado se puede terminar como cualquier trabajo que ya
  existía.
- **No cambia el orden de candados** (ADR 0074): la comprobación no toma
  ninguno.

Esto deja de ser cierto si algún día quitar un módulo **decide según el
trabajo abierto** (rechazar la baja o cancelar). Entonces la comprobación
pasa a ser una lectura con candado compartido de la fila del derecho
(`entitlement`), como último candado de la operación. Ese cambio sería de
MOD-B2 («qué impide archivar») y se anota en `etapas.md`. Hoy
`provisionCompany` solo *avisa* del trabajo abierto, y calcula ese aviso
antes de su transacción: algo creado en el mismo instante puede faltar en
el aviso, pero no se pierde (ya pasa hoy con todo módulo).

No llevan la segunda comprobación, con su razón:

| Caso | Razón |
| --- | --- |
| Operaciones que terminan algo empezado (recibir o resolver un traslado, empacar y cerrar bultos, entregar tareas, aplicar conteos) | No llevan llave: congelar permite terminarlas |
| `switchFacility` | Una sola escritura sin transacción, y solo elige dónde trabaja la persona. Cambiar justo antes de la baja deja el mismo estado. Cada operación en ese almacén lleva su propia comprobación |
| Ganchos dentro de recepciones, entradas, producción, verificación y liberación de pedidos | Leen su ajuste con `readSetting` dentro de su transacción, y el ajuste efectivo lee el estado del módulo con ese mismo cliente (3.3) |
| `updateOperationSetting` | Se comprueba en su transacción para que la regla de 3.4 sea exacta. La garantía la da el ajuste efectivo: un modo guardado mientras el módulo se quitaba nunca actúa sin el módulo |
| Analítica | Solo lee. Pantallas y servicios usan el guard de siempre. La exportación, que saca un archivo del sistema, comprueba con `getFreshEntitlements` (sin memoria) antes de armarlo. Un vencimiento por fecha vale al instante en todos los procesos; una baja a mano, en hasta 15 s (E-58, sin cambio) |
| Compras, Producción y Calidad | Siguen con el guard antes de la transacción, como hoy. Extender la comprobación dentro de la transacción a todo módulo es un cambio de todo el sistema: se anota para MOD-B2 y no entra en MOD-C1 |

La comprobación anterior a la transacción se queda en todos los puntos:
rechaza sin tomar candados y con el mensaje correcto en el caso normal.
Cuando las dos discrepan, manda la de dentro.

### 4. Puerto del origen «producido» de la verificación (D-2)

**Dónde se define.** En Inventario: `inventory/produced-origin.ts`,
exportado por su `index.ts`. Producción no puede importar Calidad (no es su
dependencia; lo prohíbe la prueba de arquitectura), y los dos dependen de
Inventario. Es además el lugar que `responsabilidades.md` (3.3) fija para
MOD-C2: allí el núcleo de la verificación se muda a Inventario y el puerto
ya está donde debe; no se rehace.

**Quién lo implementa.** Producción: `production/produced-origin.ts`, que
lee sus propias tablas.

**Cómo llega.** Como `MakeToOrder` (ADR 0094): `src/modules/registry`
lo entrega y la aplicación lo pasa como argumento a los servicios de
verificación. Calidad no importa el registro ni a Producción. Los tipos de
aprobación de pérdidas se construyen en el registro con el puerto
(`QUALITY_APPROVAL_TYPES` pasa a ser una función que lo recibe). Llamadores
que cambian: `calidad/actions.ts`, las pantallas de `calidad/verificar`,
`calidad/verificaciones`, `calidad/indicadores` y
`produccion/reportes/[id]`. Nada se registra en un global del proceso.

**Qué hace cada método y qué acoplamiento quita:**

| Hoy en Calidad | Método del puerto |
| --- | --- |
| `attributablePending` lee `production_report_line` | `pendingOf(client, casilla)`: cuánto producido espera verificación en esa casilla |
| `originsOf` lee `production_report_line` y usa `formatProductionNumber` y `formatReportNumber` | `listOf(client, casilla, página)`: líneas pendientes con su etiqueta ya armada, el reporte, quién reportó y el área |
| `getInspection` lee el reporte, arma la etiqueta y pide fotos con `reachesProductionReport` | `describe(client, actor, lineId)`: etiqueta, enlace, quién reportó y fotos que esa persona alcanza |
| `lineWaitOfReport` | `lineWaitOf(client, reportId)` |
| `decideCore` lee `production_report` y avisa con `OUTPUT_VERIFIED_NOTICE` | `verified(tx, hecho)`: avisa a quien reportó, dentro de la transacción de la decisión |
| `reportVerifications` lee `production_report_line` | `outputsOf(client, reportId)` |
| `quality/indicators.ts` lee `production_report_line.report.createdAt` | `reportedAtOf(client, lineIds)` |
| Importa `PRODUCTION_BATCH_PROCESS` y su operación desde Producción | Se importan desde Inventario, donde ya están definidos (`production-batch.ts`); no hace falta puerto |

Al terminar, Calidad no importa nada de `@/modules/production` y no lee
ninguna tabla de Producción. Sigue guardando `productionReportId` y
`productionReportLineId` en `quality_inspection`, que es su tabla.

**Sin Producción.** El puerto existe siempre porque el código está
instalado. Para una empresa que nunca tuvo Producción no hay filas: no
aparece «lo producido». Una empresa con Producción vencida y Calidad
activa sigue viendo y decidiendo lo producido que ya esperaba
verificación: termina algo empezado. Hay una implementación vacía en
Inventario que usan las pruebas de Calidad sin Producción y que cualquier
llamador recibe si no se le pasa el puerto (falla cerrado: sin orígenes
producidos).

**Lo que este puerto no hace.** No mueve el núcleo de la verificación a
Inventario (MOD-C2). No toca E-45 (Calidad lee `purchase_receipt_line`),
que ya está listada y se resuelve en MOD-C2 con el origen «recibido». No
cambia E-53 (Calidad atiende la verificación sin Calidad con
`production.output.verify`), también listada para MOD-C2. Lo que cambia
respecto a MOD-A: E-44 ya no «pasa a la lista en MOD-C1»; se resuelve.

**Lo que la prueba de arquitectura de hoy no ve.** `source-scan.ts` cuenta
importaciones `from "@/…"` e `import("@/…")`, llamadas
`cliente.modelo.método(` y `lockRows`. No ve tres caminos por los que
Calidad podría seguir leyendo Producción:

- Recorrer una relación dentro de un `select` o `include` de una tabla
  propia. Pasa hoy en `quality/indicators.ts`, que llega a
  `production_report.createdAt` desde `quality_inspection_result` sin
  llamar a ningún modelo de Producción.
- SQL directo (`$queryRaw`) que nombre una tabla de Producción.
- Llegar a Producción a través de `@/modules/registry`.

Por eso «la prueba de arquitectura sin excepciones nuevas» no basta como
prueba del puerto. Las pruebas que siguen lo cierran.

**Pruebas del puerto.** Todas contra MySQL real, con los servicios reales
de Calidad. La única pieza que no es la de producción es la
implementación del puerto que recibe cada prueba (la vacía, la real o la
real envuelta para registrar llamadas). La base nunca se simula.

| Qué se prueba | Cómo |
| --- | --- |
| **Sin importaciones de Producción** | En `architecture.int.test.ts`: ningún archivo de `src/modules/quality` importa `@/modules/production` ni `@/modules/registry`, de ninguna forma (estática, dinámica o de solo tipos), y `exceptions.ts` no tiene ninguna entrada de Calidad hacia Producción. Calidad deja de depender de Producción en su contrato, así que la regla general «un módulo solo importa sus dependencias» también lo exige |
| **Sin lecturas directas de tablas de Producción** | 1) **Estática.** El escáner se amplía para detectar, en los archivos de Calidad, los nombres de relación que llevan a un modelo de Producción, tomados del esquema (campos de modelos de otros dueños cuyo tipo es un modelo de Producción, como `productionReport` y `productionReportLine`), usados como llave de un `select`, `include` o filtro, y los nombres de tablas de Producción dentro de SQL directo. El detector trae su propio caso de comprobación, como `lint:boundaries`: un archivo temporal con un `include: { productionReportLine: … }` debe hacerlo fallar. 2) **En ejecución.** Con el registro de consultas del adaptador (`WMS_QUERY_EVENTS=1`, como `global-search.int.test.ts`), los servicios de Calidad corren con el puerto vacío sobre una empresa **con** datos de Producción: iniciar, listar, ver y decidir verificaciones, sus indicadores y los tipos de aprobación. Ninguna sentencia nombra una tabla de Producción. Con el puerto vacío, toda lectura de Producción solo puede venir de Calidad |
| **Implementación vacía sin Producción** | Empresa con Inventario y Calidad, sin Producción, con el puerto vacío y con el real. No hay orígenes «producido». «Otro» puede tomar todo lo libre de la casilla, porque `pendingOf` vale 0. `describe` de un id cualquiera responde «no existe». Decidir con un origen producido se rechaza. Los indicadores salen sin la fecha de reporte. Los tipos de aprobación se arman. Ningún servicio lanza. Además: una empresa **con** Producción a la que no se le pasa el puerto falla cerrado (sin orígenes producidos, sin error). Y una empresa con Producción vencida y Calidad activa sigue viendo y decidiendo lo producido que ya esperaba |
| **Aislamiento multiempresa** | Dos empresas con Producción y lotes por verificar, creadas a la vez. Cada método se llama con el cliente de la empresa A y con ids de la B. `pendingOf` y `listOf` no cuentan ni listan nada de la B. `describe`, `lineWaitOf` y `outputsOf` con un id de la B responden «no existe» o vacío. `reportedAtOf` con ids mezclados devuelve solo los de la A. El puerto recibe siempre el cliente de empresa (`forOrganization` o su transacción), nunca `db`: la firma lo exige y el cliente de empresa filtra solo |
| **Avisos dentro de la transacción** | `verified(tx, hecho)` escribe el aviso con la transacción de la decisión, después de sus escrituras. 1) Una decisión confirmada deja un solo aviso, para quien reportó, y ninguno para quien decidió. 2) Una decisión que se revierte después de `verified` no deja aviso. Se fuerza con una foto que no sirve, que `attachEvidencePhotos` rechaza al final de la transacción. 3) Repetir la decisión con la misma clave no deja un segundo aviso. 4) Con el puerto vacío no hay aviso y la decisión se confirma igual |
| **Sin filtraciones ni operaciones indirectas** | 1) **Solo lectura.** Salvo `verified`, ningún método escribe. Se comparan antes y después de llamarlos las filas de las tablas de Producción, de movimientos, de saldos, de la bitácora y de avisos. `verified` solo agrega un aviso. 2) **Lo que se ve.** `describe` devuelve fotos solo si la persona alcanza el reporte (`reachesProductionReport`). Para lo que la persona no alcanza dice «otra ubicación» (WMS-100). Nunca trae costos: las llaves de la respuesta se comparan con una lista cerrada. 3) **Paridad.** Para cada rol, quien ve hoy cada campo de una verificación lo sigue viendo y quien no, no: la suite existente de `tests/quality/inspections` corre sin cambios con el puerto real. 4) **Sin camino nuevo.** El puerto no se ofrece por la API ni a componentes de cliente (`server-only`), y no da permisos: cada servicio de Calidad comprueba su permiso antes de llamarlo. Una prueba por servicio llama sin el permiso y comprueba, con la implementación que registra llamadas, que el puerto no se llamó |

### 5. Integraciones opcionales

Solo corren con los dos módulos activos. Con uno apagado, la función no
se ofrece y nada falla.

| Entre | Qué se enciende | Cómo se decide |
| --- | --- | --- |
| Almacén avanzado + Compras | Recibir en tarima, cross-docking al recibir, acomodo de lo recibido | Los ajustes de Almacén avanzado se leen apagados sin el módulo (3.3) |
| Almacén avanzado + Producción | Varias áreas, acomodo de lo producido, capacidad del área | Ídem; sin el módulo, el área de sistema (sección 7) |
| Almacén avanzado + Calidad | Cuarentena y restauración como ubicaciones | Crear o cambiar el uso de una ubicación lleva la llave |
| Compras + Calidad | Verificar con plan lo recibido | Hoy. El formulario del plan ofrece «lo recibido» solo con Compras |
| Producción + Calidad | Verificar con plan lo producido; etapa «Verificación» del lote | Puerto (sección 4). El formulario ofrece «lo producido» solo con Producción |
| Inventario + Producción | Pedido a producción | Hoy (`MakeToOrder`) |

### 6. Analítica con el derecho vencido (D-6)

- El contrato de módulo gana un campo opcional `whenLapsed` con dos
  valores: `"readable"` (el de hoy, por omisión) y `"closed"`. Analítica
  declara `"closed"`.
- El registro lo pasa con el grafo; `entitles()` del guard niega **todos**
  los permisos de un módulo `"closed"` en solo lectura, también las
  lecturas y exportaciones. El código de error es nuevo,
  `module_lapsed`, con su mensaje: «El derecho de Analítica venció. Los
  indicadores vuelven a estar disponibles al renovarlo.»
- El estado sigue siendo `read_only` (no `none`): «Mi plan» dice que
  venció y no que nunca se contrató.
- Cubre las tres vías que pidió el fundador: las cuatro pantallas de
  indicadores muestran el aviso en lugar de las cifras; los servicios
  (`getWarehouseIndicators`, `getIndicatorsByFacility`, `getCountAccuracy`,
  `getProductionIndicators`, `getQualityIndicators`) rechazan; la
  exportación `indicadores` rechaza porque exige `analytics.inventory.read`.
  La API no ofrece indicadores.
- Los indicadores se calculan de las tablas operativas de cada módulo;
  Analítica no tiene tablas ni borra nada. Al renovar, todo vuelve tal
  cual.
- Toca el guard: revisor independiente.

### 7. Área de producción de sistema

- Función nueva del lugar mínimo, junto a «Preparación»:
  `ensureProductionArea(tx, organizationId, facilityId)`. Devuelve un área
  de uso «Producción» activa del almacén, o crea una llamada «Producción»,
  en la raíz, en el nivel más amplio. Así no cambia el esquema ni el
  `CHECK` de niveles (D-8).
- **Corre en su propia transacción, antes de la operación que la usa.**
  Crear una orden toma el almacén en compartido (ADR 0074); pedir después
  el mismo almacén en exclusivo dentro de esa transacción convertiría el
  candado y dos órdenes a la vez se interbloquearían. La función es
  repetible: si la operación siguiente falla, queda un área sin usar, que es
  una ubicación normal.
- La llaman crear una orden, la orden de reproceso, la solicitud de
  producción y «Dónde se produce» de la receta, solo cuando el almacén no
  tiene ningún área activa. El pedido a producción no la llama: sin área
  clara no pide (ADR 0094, sin cambio).
- Con Almacén avanzado el área se renombra, se mueve o se crean otras.
  Sin él no se edita; se archiva con las reglas de hoy.
- Carrera de dos creaciones a la vez en `tests/server/lock-order.int.test.ts`.

### 8. Sitio público y términos (D-5)

**Cómo funciona hoy la aceptación** (comprobado en el código):

- `LEGAL_DOCUMENTS.terms.version` (`src/platform/legal/documents.ts`, hoy
  `2026-11-30`) es la versión que cada persona acepta.
  `pendingLegalDocuments` compara la aceptación guardada con esa versión
  exacta.
- Si la versión sube, **todas las cuentas** quedan con un documento
  pendiente: `requireSession` las manda a `/acepta-terminos` en su
  siguiente petición.
- En las terminales compartidas, quien tiene un documento pendiente **no
  puede entrar con PIN**: `terminals/sign-in.ts` lo manda a su contraseña y
  `stillMayUsePin` (`terminal-session.ts`) cierra la sesión de PIN. El piso
  tendría que aceptar desde otro dispositivo, con contraseña, antes de
  volver a la terminal.
- La regla del proyecto (ADR 0026, PIL-09): un texto nuevo de un documento
  aceptado se publica con versión nueva. Cambiar la página de términos sin
  subir la versión deja sin prueba qué aceptó cada persona.

**Lo que dice hoy el sitio** sobre Calidad y Producción:

- Afirmaciones falsas tras MOD-C1, que no son documentos aceptados: la
  calculadora de precios (marca Producción al marcar Calidad), la pregunta
  frecuente «¿Puedo contratar Calidad sin Producción? No…», «Se contrata
  junto con Producción», «Va junto con Producción» y «Calidad (con
  Producción)».
- En los términos: «Calidad (opcional, solo junto con Producción)». Además,
  la viñeta de Inventario enumera almacenes, ubicaciones, empaque y
  traslados, que para una empresa nueva quedan en Almacén avanzado.
- El aviso de privacidad no menciona Calidad ni Producción.

**Decisión aprobada (D-5):** corregir en MOD-C1 las páginas del sitio que
no son documentos aceptados, sin precios ni promesas sobre los módulos
nuevos. La calculadora deja de marcar Producción al marcar Calidad.

**Resuelto (D-5b, fundador, 2026-12-05): los términos no cambian en
MOD-C1.**

- `LEGAL_DOCUMENTS.terms` se queda en su versión vigente (`2026-11-30`) y
  su página no se toca.
- No hay nueva aceptación general y el acceso con PIN de las terminales
  sigue igual.
- En MOD-C1 sí se corrigen las páginas públicas y la calculadora que
  describen mal la dependencia de Calidad respecto a Producción.
- La actualización de los términos queda pendiente para una revisión
  comercial y legal posterior, cuando se definan los módulos y sus
  precios. Está anotada en `etapas.md` y en `MEMORY.md`.
- Mientras tanto, los términos dicen algo más restrictivo que el sistema
  («Calidad, solo junto con Producción»), sin quitarle nada a nadie.

Una prueba de MOD-C1 fija que la versión de los términos no cambió, para
que ningún commit de la etapa obligue por accidente a aceptar de nuevo.

### 9. Migración de derechos (D-9 y D-10 resueltas)

- Una migración de expansión que **solo inserta**: por cada empresa con una
  fila `entitlement` `MODULE` `inventory`, una fila `warehouse` y otra
  `analytics` con la misma vigencia (`validFrom`, `validUntil`) y la misma
  suscripción, si no existen ya. Sin `UPDATE` ni `DELETE`. Correrla dos
  veces no duplica (llave única `organizationId, kind, key`).
- No toca `subscription_item`, `plan_version`, `plan_module_price` ni
  `plan_offer`.
- **Salida de las consultas (2026-12-06, `consulta-empresas.md`):** una
  sola empresa, sin uso, con Inventario, Compras, Producción y Calidad
  vigentes hasta el 2026-12-11 y sin suscripción; la segunda consulta,
  vacía. Es una empresa de pruebas en el servidor de AWS (fundador,
  2026-12-07: no se infiere uso de ella).
- **D-9, resuelta (2026-12-08):** las consultas no encontraron ninguna
  empresa real con Calidad vigente y Producción no vigente; la única
  empresa que hay es de pruebas. No hay nadie a quien la regla nueva le
  devuelva el uso de Calidad sin contratar, así que no hace falta ninguna
  medida.
- **D-10, alcance (2026-12-08):** la migración asigna Almacén avanzado y
  Analítica, con la vigencia y la suscripción de su Inventario, **solo a
  las empresas que existan cuando se ejecute con autorización**; hoy, esa
  única empresa de pruebas de AWS, que los recibiría hasta la fecha en que
  venza su Inventario en ese momento. Es una medida de transición para no
  quitarle nada a una empresa que ya existe (derecho adquirido) y **no es
  una regla automática para clientes futuros**: una empresa nueva recibe
  solo los módulos que se le contraten o asignen con `provisionCompany`
  (las demostraciones, todo lo disponible), y el script no corre solo ni
  en cada despliegue. Correrlo otra vez más adelante alcanzaría a toda
  empresa con Inventario que exista entonces, así que cada ejecución pide
  su propia autorización, con el SQL exacto, las empresas afectadas y el
  resultado esperado a la vista.
- **Orden:** la migración se ejecuta en la misma ventana que el
  despliegue del código que exige los módulos nuevos. Si el código se
  despliega antes, la empresa de pruebas queda sin Almacén avanzado ni
  Analítica hasta ejecutarla (sección 14, riesgos).
- **Rastro:** cada ejecución con `--aplicar` deja su evento en
  `platform_audit_event` dentro de la misma transacción (sección 14).
- El sembrado de desarrollo y los scripts (`seed-dev`, `test-company`,
  `load-test`) conceden los módulos nuevos para que la cuenta demo siga
  viendo todo. Las demostraciones ya reciben todo lo disponible.

### 10. Pruebas

Todas contra MySQL real, con los servicios reales. Ninguna se elimina ni
se debilita y ninguna base se sustituye por una simulación. Una prueba
que afirma una regla que cambia se reescribe para afirmar la nueva, y el
informe dice cuáles. Los grupos van separados porque cada uno responde a
una pregunta distinta; ninguno sustituye a otro.

**10.1 Barrido de las 32 combinaciones** (`combinations.int.test.ts`).
Las 32 combinaciones posibles de los cinco módulos opcionales sobre
Inventario, sacadas del registro. En cada una: todo servicio de un módulo
que falta rechaza; solo se ofrece lo suyo (rutas, menú, permisos
efectivos); y saldos y valor cuadran (`reconcileStock`, `reconcileValue`).
Es un barrido ancho y corto por combinación: no recorre flujos.

**10.2 Diez recorridos completos** (`journeys.ts`, los de la sección 8
del plan). Cada uno es un flujo de punta a punta en su combinación, por
ejemplo Producción sin Almacén avanzado con su área de sistema, o Calidad
sin Producción. Comprueba el resultado final y la conciliación.

**10.3 Concurrencia** (`Promise.all` sobre los servicios reales, varias
rondas, y `SHOW ENGINE INNODB STATUS` si algo se interbloquea; un
interbloqueo se investiga, no se reintenta):

| Qué | Dónde |
| --- | --- |
| Comprobación dentro de la transacción con la memoria vieja: se deja `getEntitlements` en «activo», el derecho se cierra directo en la base sin invalidar (como otro proceso) y cada punto de 3.6 rechaza sin escribir | Nuevo, por punto |
| La espera de candados no deja pasar una baja: una transacción retiene el producto o la ubicación, la operación pasa la comprobación previa y espera, el módulo se quita y se suelta el candado. La operación rechaza y no queda nada escrito | Nuevo; `createWave`, `packStock`, `saveReplenishmentRule`, `sendFacilityTransfer` |
| Lo mismo con un vencimiento por fecha que se cumple durante la espera | Nuevo |
| `setMemberScope` contra `deactivateModule` a la vez: van en fila por la fila de la empresa y el resultado es uno de los dos órdenes posibles | Nuevo |
| Cada punto de 3.6 contra `deactivateModule` a la vez, en rondas: no hay interbloqueos, cada resultado es «hecho» o el rechazo del módulo, y la conciliación queda vacía | Nuevo |
| Dos creaciones de una orden a la vez sin Almacén avanzado crean una sola área de sistema | `lock-order` |
| Dos empresas con módulos distintos, creadas a la vez | `isolation.int.test.ts` |

**10.4 Permisos:**

| Qué | Dónde |
| --- | --- |
| Seis módulos, relaciones iguales a `dependencias.md`, cada permiso con un solo dueño | `registry.int.test.ts`, `contracts.int.test.ts`, `catalog.test.ts` |
| Los catorce nombres nuevos por rol, igual que antes; Gerencia con todas las lecturas | `catalog.test.ts`, `permissions.int.test.ts` |
| Terminal con PIN y soporte con los nombres nuevos | `policy.test.ts`, `permissions.int.test.ts` |
| API: ninguna capacidad nueva; una llave no gana nada | `tests/modularity/api.int.test.ts` |
| Segunda llave: cada punto de creación rechaza sin el módulo, antes y dentro de la transacción | Nuevo, por punto |
| Analítica: sin ella, ni pantallas, ni servicios, ni archivo; vencida, lo mismo con `module_lapsed`; la exportación lee el estado sin memoria | `indicators`, `dashboards`, indicadores de Producción y Calidad |

**10.5 Persistencia** (lo que queda en la base y lo que vuelve):

| Qué | Dónde |
| --- | --- |
| Ajuste efectivo: cada gancho queda dormido con su ajuste guardado encendido y el módulo inactivo; el valor guardado no se toca | Nuevo, por gancho |
| Volver al valor por omisión sin el módulo borra el modo guardado (compara contra el guardado, no contra el efectivo) y un valor distinto se rechaza; al recontratar no regresa el modo | Nuevo |
| Congelar: con el derecho vencido se recibe un traslado en camino, se termina un empaque, se entrega un acomodo y se aplica un conteo generado; no se crea nada nuevo | Nuevo |
| Un pedido surtido se despacha con el empaque guardado encendido y el módulo inactivo | Nuevo |
| Analítica renovada: las mismas cifras que antes de vencer | `indicators`, `dashboards` |
| Activación: Calidad sin Producción; quitar Producción con Calidad activa; nada sin Inventario; estado efectivo transitivo cuando Inventario vence | `lifecycle`, `production-roles`, `dependencies`, `processes`, `tests/quality/module-guard` |
| Migración: antes y después, mismas filas y mismas operaciones; repetirla no duplica; el código anterior ignora los derechos nuevos; una falla revierte todo y solo deja un evento fallido en la bitácora de plataforma | Nuevo; prueba de MOD-D1 ampliada |
| La versión de los términos no cambia (D-5b) | Nuevo |

**10.6 Aislamiento y puerto:**

| Qué | Dónde |
| --- | --- |
| Calidad sin Producción: planes, defectos, lo devuelto, «otro», cuarentena; no se ofrece lo producido | Nuevo en `tests/quality` |
| Calidad con Producción y con Compras: todo lo de hoy, sin cambios en la suite | `tests/quality/inspections` |
| Puerto: sin importaciones, sin lecturas directas (estática y en ejecución), implementación vacía, multiempresa, avisos en la transacción, sin filtraciones (sección 4) | `architecture.int.test.ts` ampliada; nuevo en `tests/quality` |
| Una tabla nueva de empresa tiene su dato en la prueba de dos empresas | `two-companies.int.test.ts` |

### 11. Límites entre etapas

| Etapa | Qué hace | Qué de esto **no** es de MOD-C1 |
| --- | --- | --- |
| MOD-C1 | Contratos, permisos, segunda llave limitada, puerto del origen producido, Analítica cerrada al vencer, área de sistema, derechos | — |
| MOD-C2 | Mover hojas a `src/modules/warehouse` y el motor de indicadores a `src/modules/analytics`; partir `platform/locations`; mudar `platform/catalog` y `platform/contacts`; el núcleo de la verificación a Inventario; orígenes «recibido» y «devuelto»; partir `inventory/index.ts` | Cualquier movimiento de archivos |
| MOD-B2 | Que cada módulo declare sus permisos, propósitos, capacidades y menú; qué impide archivar; cifras de la consola; ciclo del núcleo; escrituras cruzadas de Producción | Que la plataforma deje de nombrar `"warehouse"` en sus puntos de creación |
| MOD-D2 | Recorridos en navegador de las 32 combinaciones, `verify:ui` y `verify:a11y` por combinación, manuales finales | Pruebas de navegador por combinación |

Si al implementar aparece algo de otra etapa, se documenta y se pide
decisión.

### 12. Reversión

| Paso | Cómo se revierte | Qué queda |
| --- | --- | --- |
| Código de MOD-C1 | `volver` a la versión anterior | Nada en el código |
| Migración de derechos | No se revierte: el código anterior ignora los derechos `warehouse` y `analytics` (se prueba) | Filas de derechos sin efecto |
| Área de producción de sistema | — | Ubicaciones «Producción» que siguen siendo ubicaciones normales |
| Permisos renombrados | Revertir el commit | Correos de avisos en cola con un nombre nuevo quedan sin enviar |

Nada de MOD-C1 borra ni reescribe datos.

### 13. Decisiones

Todas resueltas; no queda ninguna pendiente.

| # | Decisión | Resolución |
| --- | --- | --- |
| D-5b | Términos | 2026-12-05: no cambian en MOD-C1 (sección 8) |
| D-9 | Empresas con Calidad vigente y Producción no vigente | **Resuelta el 2026-12-08:** las consultas del 2026-12-06 no encontraron empresas reales en esa situación; la única empresa es de pruebas en AWS. No aplica ninguna medida |
| D-10 | Regla y alcance de la migración de derechos | **Condiciones fijadas el 2026-12-07 y alcance precisado el 2026-12-08:** solo inserta, es idempotente, copia vigencia y suscripción de Inventario, no actualiza ni borra, no cambia planes ni precios. Asigna los derechos solo a las empresas que existan al ejecutarla con autorización (hoy, la empresa de pruebas de AWS); **no es una regla automática para clientes futuros**, que reciben solo lo que se les contrate. Cada ejecución pide su propia autorización (sección 9) |
| D-13 | Cancelar un traslado en borrador sin Almacén avanzado | **Aprobada el 2026-12-07** (alternativa A): sin Almacén avanzado, cancelar un borrador se autoriza con `inventory.facility_transfer.resolve`, que tienen exactamente los mismos roles que antes; la excepción vale solo para esa operación, deja su rastro y no mueve existencias ni borra nada |

**De dónde sale D-13.** Salió al revisar los puntos de la sección 3.6.
`cancelFacilityTransfer` comprueba hoy
`inventory.facility_transfer.create`, que con D-3 pasa a
`warehouse.facility_transfer.create`. Sin Almacén avanzado ese borrador
ya no se podría cancelar. Y `archiveFacility` rechaza un almacén con
traslados en borrador, en el origen o en el destino. Con B, una empresa
que quita Almacén avanzado con un borrador abierto no puede archivar
ninguno de los dos almacenes hasta recontratar el módulo. Un borrador no
aparta nada, así que no hay riesgo para las existencias; es un trabajo
empezado que no se puede cerrar. Cancelar es terminar, no crear, y la
regla «congelar» pide que se pueda terminar.

## Consecuencias

- Una empresa nueva con solo Inventario ya no ve funciones avanzadas ni
  indicadores. Las existentes conservan todo por derecho adquirido.
- Calidad se puede contratar sin Producción.
- La plataforma nombra el id `"warehouse"` en sus puntos de creación hasta
  MOD-B2.
- `readSetting` hace hasta dos consultas más por transacción cuando lee un
  ajuste de un módulo opcional.
- Catorce permisos cambian de nombre; los roles no cambian.

## Riesgos

| Riesgo | Cómo se contiene |
| --- | --- |
| Trabajo a medias atorado al quitar Almacén avanzado | La llave solo en puntos de creación; permisos de terminar en Inventario; prueba de «congelar» |
| Un modo guardado sigue actuando sin el módulo | Ajuste efectivo; prueba por gancho |
| Un permiso renombrado deja a un rol sin acceso | `catalog.test.ts` contra la matriz; permisos por rol y combinación; revisor |
| Interbloqueo al crear el área de sistema | Transacción propia; prueba de carrera |
| El puerto queda decorativo | La prueba de arquitectura exige que Calidad no importe Producción ni lea sus tablas |
| La migración copia mal una vigencia | Solo inserta; prueba con datos de la forma real; respaldo verificado antes de migrar |
| Analítica cerrada bloquea algo que no es indicador | Solo los permisos `analytics.*`; el resumen del día y los reportes de Compras no cambian de permiso |
| Más consultas por transacción | Memoria por transacción; medir en las pruebas de costo existentes |
| Una operación pasa la comprobación previa con un estado viejo y escribe después de la baja del módulo | Comprobación dentro de la transacción en cada punto de 3.6; pruebas con la memoria vieja, con espera de candados y con vencimiento durante la espera |
| La comprobación dentro de la transacción cambia el orden de candados | No toma candados: es una lectura simple en READ COMMITTED o después del candado de la empresa |
| Calidad sigue leyendo Producción por una relación o por SQL directo | Detector ampliado con su caso de comprobación; prueba en ejecución con el registro de consultas y el puerto vacío |
| Volver al valor por omisión responde «ya estaba» sin borrar el modo | Comparar contra el valor guardado; prueba |

## Lo que no se verificó

- Ningún diseño de este ADR está programado ni probado todavía.
- El servidor no se consultó.
- El efecto de subir la versión de los términos se describe por lectura del
  código; no se ejecutó (y con D-5b no se sube).
- La sección 3.6 se escribió leyendo el código: el nivel de aislamiento de
  cada transacción, los candados de `deactivateModule` y la memoria de
  `getEntitlements`. Ninguna de sus pruebas existe todavía.

## 14. Implementación (2026-12-07)

Lo que quedó en el código y en qué se aparta del diseño de arriba. Donde
difieren, manda esta sección.

**Desvíos del diseño:**

1. **Migración de derechos como script, no como migración de Prisma.**
   Una migración de Prisma corre sola en `db:deploy` y en cada despliegue;
   la autorización pide presentar el SQL y las empresas antes de ejecutar.
   Se escribió `npm run mod-c1:derechos` (`scripts/mod-c1-entitlements.mts`,
   con la lógica genérica en `src/platform/billing/granted-with.ts`): por
   omisión solo muestra las empresas, los derechos que se agregarían y el
   SQL exacto de cada fila (`INSERT … SELECT … FROM DUAL WHERE NOT EXISTS`);
   escribe solo con `--aplicar`. Solo inserta, copia vigencia y suscripción
   del derecho de Inventario, no toca planes, precios ni suscripciones, no
   se aplica a empresas futuras y repetirlo no duplica.
2. **Consecuencia de orden:** desplegar este código antes de ejecutar el
   script deja a las empresas existentes sin Almacén avanzado ni Analítica
   (solo hay una, de prueba, en el servidor de AWS). El orden de la sección
   9 (migración antes del código) se cumple ejecutando el script, con su
   autorización, antes del despliegue o inmediatamente después.
3. `assertModuleReadable` (guard) se agregó para los indicadores de
   Producción y Calidad, que piden su módulo operativo además de
   `analytics.*` (sección 6): rechaza con el módulo ausente o, si cierra al
   vencer, vencido.
4. Puerto de Calidad: `pendingOf` devuelve las líneas sin procesar y
   Calidad hace la cuenta; con Producción disponible y sin puerto, Calidad
   falla cerrado (sin orígenes «producido», sin error).
   `QUALITY_APPROVAL_TYPES` pasó a `qualityApprovalTypes(puerto)`.
5. `setMemberScope` responde el motivo `zones_need_module` (con su
   mensaje) en vez de lanzar, como las demás reglas de equipo.
   `switchFacility` a un almacén que no es el principal sin Almacén
   avanzado responde `formError`.
6. El ajuste efectivo memoriza el estado de módulos por transacción: hasta
   dos consultas más por transacción. Tres pruebas de costo subieron su
   tope por eso (indicadores 66 → 68 y 52 → 54; búsqueda de un pedido
   40 → 41).
7. Las pantallas de indicadores enlazan con el permiso **y** con Analítica
   contratada (`moduleState("analytics") !== "none"`): vencida, el enlace
   sigue y la pantalla muestra «El derecho de Analítica venció»
   (`LapsedModuleState`); sin contratar, el enlace no aparece.
8. El mecanismo de dependencia entre módulos de negocio sigue probado con
   un grafo de prueba (`tests/setup/legacy-graph.ts`, Calidad sobre
   Producción); las pruebas con el grafo real afirman la regla nueva.
9. El formulario del plan de inspección ofrece «lo producido» solo con
   Producción y «lo recibido» solo con Compras, o si el borrador ya lo
   tenía marcado (`offeredInspectionOrigins`, regla pura en
   `plan-rules.ts`). El servicio sigue aceptando los tres orígenes.
10. La sección «Calidad» del menú abre `/calidad`, que comprueba
    `quality.inspection.read` y el módulo y lleva a Verificaciones. La
    pantalla de Verificaciones no cambió (sigue sirviendo a quien verifica
    lo producido sin Calidad).
11. D-13: con Almacén avanzado vencido, la ficha del traslado ofrece
    «Cancelar este traslado» a quien tiene
    `inventory.facility_transfer.resolve`. Con el módulo quitado del todo,
    las pantallas de traslados no abren (leer es `warehouse.*`): el
    borrador se cancela por el servicio, no desde la pantalla. Anotado
    como hallazgo para una etapa posterior.
12. `getIndicatorsByFacility` exige Almacén avanzado (en uso o en solo
    lectura); `getWarehouseIndicators` sin él no calcula zonas ni el tiempo
    de acomodo.

**Pruebas nuevas:** `tests/modularity/warehouse-key.int.test.ts` (19
puntos rechazan dentro de su transacción con la memoria del proceso vieja
y trabajan con el módulo vigente; congelar: con el derecho vencido se
recibe un traslado, se entrega un acomodo y se aplica un conteo generado,
y no empieza nada nuevo), `analytics.int.test.ts`,
`entitlement-migration.int.test.ts`, `tests/quality/without-production`,
`tests/production/system-area` (cuatro órdenes a la vez crean una sola
área), empaque congelado y despacho con el modo guardado en
`packing.int.test.ts`, D-13 en `facility-transfers.int.test.ts`, la versión
de los términos en `documents.test.ts` y el sitio en
`src/app/(sitio)/quality-dependency.test.ts`.


**Revisión independiente (2026-12-07):** veredicto «unir», sin hallazgos
críticos ni mayores. Se corrigieron dos menores:

13. Invitar limitando a zonas sin Almacén avanzado se rechaza con el mismo
    mensaje que `setMemberScope` (`createInvitation`, dentro de su
    transacción); limitar a almacenes completos sigue. Prueba en
    `warehouse-key.int.test.ts`.
14. La ronda de conteos cíclicos solo deja de recorrer los programas de una
    empresa cuando el rechazo es de módulo (`module_not_contracted`,
    `module_read_only`, `module_lapsed`); cualquier otro rechazo se registra
    y sigue con el siguiente programa, como antes. La ronda de reposición
    ya atrapaba cualquier rechazo antes de MOD-C1 y no se tocó.

**Quedan anotados, sin corregir en MOD-C1:**

- El área de producción de sistema se crea (en su propia transacción)
  antes de validar el resto de la solicitud o de la orden
  (`submitProductionRequest`, `createProductionOrder`, `createReworkOrder`):
  si la validación falla, el área «Producción» queda creada. Es inofensiva
  (es la misma que se crearía en el siguiente intento) pero permanente.
  Etapa posterior: crearla después de validar.
- Una empresa sin ninguna fila de derecho de Almacén avanzado (nunca lo
  tuvo) no abre las pantallas de traslados, y el aviso de trabajo abierto
  de Almacén avanzado promete que lo empezado «se podrá recibir o
  resolver»: con el módulo quitado del todo eso se hace por el servicio,
  no desde la pantalla (relacionado con el punto 11). Etapa MOD-C2.
- Con Producción en «none», «Otro» puede tomar existencias producidas que
  esperan etapas de su lote (ya no hay documento `production.batch` que lo
  impida). Riesgo bajo: sin Producción no se producen lotes nuevos.
- Sin Almacén avanzado no se puede renombrar el área de producción de
  sistema (editar ubicaciones es de ese módulo).
- `readSetting` del ajuste efectivo exige el grafo de módulos declarado;
  un script nuevo que lea ajustes importa antes `@/modules/registry`.
- **Orden de despliegue:** si se despliega este código antes de correr la
  migración de derechos, las empresas existentes quedan sin Almacén
  avanzado y sus modos guardados (acomodo por tareas, tarimas, empaque,
  olas, reposición, conteos) se leen con su valor por omisión hasta que
  corra. La migración debe ejecutarse en la misma ventana que el
  despliegue, con autorización del fundador para esa ejecución.
- Al renombrar permisos se reescribieron cinco comentarios que ya existían
  (solo el nombre del permiso).

**Correcciones finales (2026-12-08, pedidas por el fundador al cerrar
MOD-C1):**

15. **D-9, D-10 y D-13** quedan resueltas en las secciones 9 y 13; ninguna
    sigue en una tabla de pendientes.
16. **`createWave` con el módulo quitado mientras espera.** Prueba nueva en
    `warehouse-key.int.test.ts` («creating a wave refuses after waiting for
    the product of its orders, and releases nothing»), con MySQL real y en
    sus dos variantes: el módulo se quita antes de llamar y mientras la
    operación espera el candado del producto de su pedido (retenido por
    otra transacción con `whileHoldingProduct`). En las dos responde con el
    rechazo del módulo, el pedido sigue en borrador y no queda ninguna
    reserva. Se comprobó que la prueba detecta el hueco: quitando
    temporalmente `assertModuleInUseWithin` de `waves.ts`, las dos
    variantes fallan; después se restauró el archivo sin cambios.
17. **Bitácora de la migración de derechos.** `applyModulesGrantedWith`
    inserta todas las filas en **una** transacción (`LOCKING_TRANSACTION`)
    y, dentro de ella, registra en `platform_audit_event` un evento
    `entitlements.granted_with` `SUCCESS` por empresa (derechos agregados,
    los que ya existían, insertados y omitidos) y uno de resumen
    (`target` `entitlement_migration` con el id de la corrida, empresas,
    insertados, omitidos y `resultado: "aplicada"`), todos con el mismo
    `correlationId` y la fecha y hora del evento. Si algo falla, la
    transacción se revierte entera, incluidos esos eventos, y después se
    registra un solo evento `FAILED` (`recordPlatformEventSafely`) con las
    empresas planeadas, 0 insertados, `resultado: "revertida"` y el nombre
    del error; nunca queda un evento de éxito sin sus filas. El script
    imprime el id de la corrida. Pruebas en
    `entitlement-migration.int.test.ts` (eventos de la corrida, segunda
    corrida sin inserciones y falla con reversa completa).
18. **Actor (2026-12-08, reemplazado el 2026-12-10 por el punto 19).**
    Un script de línea de comandos no tiene sesión, así que no se inventó
    un actor: `actorUserId` quedaba vacío y se propuso `--personal`.

**Identidad de quien ejecuta la migración (2026-12-10, autorizado por el
fundador):**

19. **`--personal <correo>`.** `npm run mod-c1:derechos` sin opciones solo
    muestra; `--aplicar` exige `--personal` y se rechaza antes de preguntar
    nada si falta; `--personal` sin `--aplicar` confirma la identidad, no
    escribe y desecha la confirmación (sirve para ensayar). Diseño:
    - **No es un sistema paralelo:** `confirmStaffAtCommandLine`
      (`src/platform/staff/command-line.ts`) hace el mismo inicio de sesión
      de Better Auth que la pantalla de Ingresar (`signInEmail` con la
      contraseña y, con dos pasos activos, `verifyTOTP` o
      `verifyBackupCode` sobre su reto firmado), con el mismo hash, el
      mismo reto de dos pasos (vence a los 10 minutos) y el mismo candado
      de un solo uso del código (`throttleKeys.totpUsed`). Los intentos van
      con `reserveAttempt` antes de verificar y `settleFailure` o
      `refundAttempt` después, sobre la llave `throttleKeys.stepUp` de la
      persona (la misma de la confirmación de la consola: 5 fallos en 15
      minutos bloquean los dos caminos).
    - **Quién puede:** solo personal de plataforma activo con rol `ADMIN`,
      correo confirmado y dos pasos activos. Correo inexistente, cuenta
      sin rol, otro rol o contraseña equivocada reciben el mismo mensaje;
      los rechazos de personal quedan como `console.step_up_failed` (campo
      rol, contraseña, código o código usado; nunca el valor). El correo
      solo no basta: sin contraseña y código válidos no hay confirmación.
    - **Secretos:** contraseña y código se piden después de arrancar, sin
      eco en una terminal (modo crudo; Ctrl+C o Ctrl+D cancelan) o por
      renglones de la entrada estándar si no es terminal; nunca por
      argumentos ni variables de entorno, y no se imprimen ni se guardan.
    - **La confirmación es una sesión de Better Auth** creada solo después
      de los dos factores, con vencimiento recortado a 5 minutos
      (`COMMAND_LINE_CONFIRMATION_MINUTES`) y agente «WARESYS línea de
      comandos». Su token vive solo en memoria del proceso (no se serializa
      con la confirmación). `applyModulesGrantedWith` la **consume dentro
      de su transacción**, antes del primer `INSERT`: vuelve a leer el
      personal (activo y `ADMIN`) y borra esa sesión por token, persona,
      vigencia y antigüedad; si no borra exactamente una, lanza
      `StaffConfirmationExpired` y no escribe nada. Así una confirmación
      vencida, ya usada, de otra operación, de alguien que perdió el rol o
      fue retirado, no aplica. Si la migración falla, la reversa también
      devuelve la sesión y el script la borra al terminar
      (`discardStaffConfirmation`); si el proceso muere, vence sola en 5
      minutos.
    - **Bitácora:** los eventos por empresa y el resumen siguen dentro de
      la transacción y llevan `actorUserId` y `actorRole` de la persona
      confirmada; los metadatos dicen «línea de comandos, con contraseña y
      segundo paso de una cuenta de personal», la hora de confirmación y,
      como dato informativo, la cuenta del sistema y `SUDO_USER`. Una falla
      deja un solo evento `FAILED` con ese actor y el nombre del error.
    - **Límite que no resuelve:** quien puede correr el comando en el
      servidor también puede leer `.env.local` y escribir en la base sin
      pasar por él. `--personal` da atribución confiable a la ejecución
      normal, no protege contra quien ya tiene la cuenta del sistema. La
      única ejecución sigue pidiendo autorización expresa del fundador.
    - Pruebas en `tests/modularity/entitlement-migration-identity.int.test.ts`
      (MySQL real, flujo real de Better Auth y el comando corrido con la
      entrada estándar, nunca con `--aplicar`) y
      `entitlement-migration.int.test.ts`; comprobado a mano en una
      pseudoterminal que la contraseña no se ve y que Ctrl+C cancela.

La migración **no se ejecutó** sobre ninguna base con datos de empresas.
