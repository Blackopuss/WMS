# 0110 · Implementación de MOD-C1: separación lógica de módulos

- Estado: **propuesto**. Las decisiones D-1 a D-8, D-11 y D-12 las aprobó
  el fundador el 2026-12-06. La implementación espera su autorización
  expresa, la decisión D-5b (términos) y las consultas al servidor que
  resuelven D-9 y D-10.
- Fecha: 2026-12-06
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

**3.1 Comprobación explícita de un módulo.** Función nueva del guard
(`platform/billing/guard.ts`), junto a `assertModulePermission`:
`assertModuleInUse(organizationId, moduleId)`. Lee el estado efectivo con
`getEntitlements` y lanza `ForbiddenError` con los códigos y mensajes que
ya existen (`module_not_contracted`, `module_read_only`). Se llama antes de
abrir la transacción, como el permiso. Las pantallas ya tienen
`access.hasModule(id)`. Dentro de una transacción se usa
`readModuleStates(tx, organizationId)`, que ya existe.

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
- El estado se lee una vez por cliente (memoria atada al objeto del
  cliente, que vive lo que su transacción): como mucho dos consultas más por
  transacción que lea un ajuste de un módulo opcional.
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

**3.5 Rondas y avisos.** Las rondas `inventory.replenishment` e
`inventory.cycle_counts` y los tipos de aviso `inventory.transfer_incoming`
e `inventory.transfer_differences` declaran `module: "warehouse"`. Sus
claves no cambian.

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

**Pendiente (D-5b):** los términos. Cambiar su texto obliga a subir la
versión y, con ello, a que todas las cuentas acepten de nuevo, con el
efecto en las terminales descrito arriba. Opciones en la sección 13.

### 9. Migración de derechos (pendiente de D-9 y D-10)

- Una migración de expansión que **solo inserta**: por cada empresa con una
  fila `entitlement` `MODULE` `inventory`, una fila `warehouse` y otra
  `analytics` con la misma vigencia (`validFrom`, `validUntil`) y la misma
  suscripción, si no existen ya. Sin `UPDATE` ni `DELETE`. Correrla dos
  veces no duplica (llave única `organizationId, kind, key`).
- No toca `subscription_item`, `plan_version`, `plan_module_price` ni
  `plan_offer`.
- La regla final la confirma el fundador con la salida de las consultas
  (D-10). Lo mismo para las empresas con Calidad vigente y Producción no
  vigente (D-9).
- **Orden:** la migración se despliega antes de que el código exija los
  módulos nuevos (paso C1-3 antes de C1-4). Ningún estado intermedio le
  quita nada a nadie.
- El sembrado de desarrollo y los scripts (`seed-dev`, `test-company`,
  `load-test`) conceden los módulos nuevos para que la cuenta demo siga
  viendo todo. Las demostraciones ya reciben todo lo disponible.

### 10. Pruebas

Todas contra MySQL real, con los servicios reales. Ninguna se elimina ni
se debilita; una que afirma una regla que cambia se reescribe para afirmar
la nueva, y el informe lista cuáles.

| Qué | Dónde |
| --- | --- |
| Seis módulos, relaciones iguales a `dependencias.md`, cada permiso con un solo dueño | `registry.int.test.ts`, `contracts.int.test.ts`, `catalog.test.ts` |
| Las 32 combinaciones: cada servicio de un módulo que falta rechaza; cada combinación ofrece solo lo suyo; saldos y valor cuadran | `combinations.int.test.ts` |
| Diez recorridos completos (sección 8 del plan) | `journeys.ts` |
| Activación: Calidad sin Producción; quitar Producción con Calidad activa; nada sin Inventario | `lifecycle`, `production-roles`, `tests/quality/module-guard` |
| Estado efectivo transitivo: Inventario vence y los cinco quedan en solo lectura | `dependencies`, `processes` |
| Segunda llave: cada punto de creación rechaza sin el módulo; cada gancho duerme con su ajuste guardado encendido; un pedido surtido se despacha con el empaque guardado encendido; un ajuste vuelve a su valor por omisión sin el módulo y no se enciende | Nuevo, por punto |
| Congelar: con el derecho vencido se recibe un traslado en camino, se termina un empaque, se entrega un acomodo y se aplica un conteo generado; no se crea nada nuevo | Nuevo |
| Analítica: sin ella, ni pantallas, ni servicios, ni archivo; vencida, ídem con `module_lapsed`; renovada, las mismas cifras | `indicators`, `dashboards`, indicadores de Producción y Calidad |
| Calidad sin Producción: planes, defectos, lo devuelto, «otro», cuarentena; no se ofrece lo producido | Nuevo en `tests/quality` |
| Calidad con Producción y con Compras: todo lo de hoy | `tests/quality/inspections` |
| Puerto: Calidad no importa Producción ni lee sus tablas | `architecture.int.test.ts` sin excepciones nuevas |
| Producción sin Almacén avanzado: orden de punta a punta en el área de sistema; dos creaciones a la vez crean una sola área | Nuevo; `lock-order` |
| Migración: antes y después, mismas filas y mismas operaciones; repetirla no duplica; el código anterior ignora los derechos nuevos | Nuevo; prueba de MOD-D1 ampliada |
| API: ninguna capacidad nueva; una llave no gana nada | `tests/modularity/api.int.test.ts` |
| Terminal con PIN y soporte con los nombres nuevos | `policy.test.ts`, `permissions.int.test.ts` |
| Aislamiento: dos empresas con módulos distintos, creadas a la vez | `isolation.int.test.ts` |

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

### 13. Decisiones pendientes

| # | Decisión | Opciones | Recomendación |
| --- | --- | --- | --- |
| D-5b | Términos | A: no tocarlos en MOD-C1; cambiarlos una sola vez cuando se decidan los precios de los módulos nuevos (D-11), que obligará a enumerarlos de todos modos, o con la revisión legal pendiente. B: subir la versión en MOD-C1, con nueva aceptación de todas las cuentas y el piso sin PIN hasta aceptar | A. Mientras tanto los términos dicen algo más restrictivo de lo que el sistema permite, sin quitarle nada a nadie |
| D-9 | Empresas con Calidad vigente y Producción no vigente | Con la salida de la segunda consulta | — |
| D-10 | Regla de la migración | Misma vigencia y suscripción que Inventario, para toda empresa con Inventario | Confirmar con la salida de la primera consulta |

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
| Más consultas por transacción | Memoria por cliente; medir en las pruebas de costo existentes |

## Lo que no se verificó

- Ningún diseño de este ADR está programado ni probado todavía.
- El servidor no se consultó.
- El efecto de subir la versión de los términos se describe por lectura del
  código; no se ejecutó.
