# Plan de MOD-C2: separación física

Rama `Reacomodo`, commit `1d476f4` · 2026-12-10 · ADR 0109 y ADR 0110.

**Es un plan sin implementar. MOD-C2 no se abre sin aprobación del
fundador**, y tampoco ninguna de sus subetapas. No se movió ningún archivo,
no se cambió el esquema y no se tocaron derechos. Todo lo de abajo sale de
leer el código en ese commit (búsquedas de importaciones, llamadas de Prisma
y `lockRows`), no solo de los documentos; donde los documentos dicen otra
cosa, se señala.

Fuentes: `etapas.md` (MOD-C2 y MOD-D2), `clasificacion-de-archivos.md`,
`responsabilidades.md` (sección 3), `excepciones.md`, `dependencias.md`,
`defectos.md`, `migracion.md`, `plan-mod-c1.md` (secciones 2, 9.2, 13 y 14)
y el ADR 0110 (secciones 4, 11, 13 y 14, incluido «Quedan anotados»).

## 1. Qué tiene que resolver MOD-C2

### 1.1 Lo que dicen los documentos

`etapas.md`: «solo de lugar y de dueño; ninguna función cambia lo que
hace». Mover las hojas a `src/modules/warehouse`, el motor de indicadores a
`src/modules/analytics`, `platform/catalog` a Inventario, partir
`platform/locations`, `platform/contacts` a Compras, la verificación básica
a Inventario, las integraciones a su carpeta y partir `inventory/index.ts`
en dos entradas. Aceptación: un commit por movimiento con diff solo de rutas
e importaciones; T1 solo con P-1 a P-8; prueba de frontera
Inventario–Calidad; `src/app` no importa el motor de Inventario.

### 1.2 Estado real de hoy

| # | Problema | Evidencia en el código |
| --- | --- | --- |
| R-1 | Los módulos nuevos están vacíos | `src/modules/warehouse` y `src/modules/analytics` tienen solo `contract.ts` e `index.ts` (18 líneas cada uno). Todo lo de Almacén avanzado y Analítica sigue en `src/modules/inventory` (137 archivos, 63,640 líneas con pruebas) |
| R-2 | La interfaz de Inventario mezcla pantalla y motor (E-56) | `inventory/index.ts` exporta **878** nombres (los documentos dicen 698). La app usa 369; otros módulos y el registro usan 103, de los cuales **97 solo los usan módulos** (`writeStatusChange`, `postDisposal`, `checkPlacement`, `holdStock`, `pickSources`, `postReceiptEntry`, `postProduction`, `cancelLockedTasks`…). Solo 6 nombres los usan los dos (`formatStock`, `STOCK_STATUS_LABELS`, `StockStatus`, `InventoryActor`, `IMPORT_COLUMNS`, `SHIPMENT_PROCESS`). Hoy **ninguna pantalla usa un nombre del motor**: la regla todavía no existe pero tampoco hay que corregir nada |
| R-3 | Varias «hojas» de Almacén avanzado escriben tablas de Inventario | Ver 1.3. Moverlas tal cual a `src/modules/warehouse` hace fallar T1: la regla de `architecture.int.test.ts` (`breaksTheRule`) no deja a un módulo escribir ni bloquear tablas de otro, aunque sea su dependencia |
| R-4 | Archivos de la base importan «hojas» | `counts.ts` → `cycle-counts` (`todayCountsWhere`); `count-accuracy.ts` → `cycle-counts` (`shiftDay`); `slotting.ts` → `cycle-counts` (`abcClassesOf`); `search.ts` → `facility-transfers` (`getFacilityTransfer`); `search.ts` y `traceability.ts` → `facility-transfer-states`; `exports.ts` → `indicator-export`. Inventario no puede importar a Almacén avanzado ni a Analítica |
| R-5 | El «motor de Analítica» lo usan otros módulos | `indicator-rules.ts` (puro, sin dependencias de Inventario) lo importan `production/indicators.ts` y `quality/indicators.ts` (11 sitios). Producción y Calidad no dependen de Analítica: no puede ir a `src/modules/analytics` |
| R-6 | Calidad todavía cruza a otros módulos | `quality/inspections.ts` (3,087 líneas) lee `purchase_receipt_line` (E-45), bloquea `customer_return` (E-33) y atiende a empresas sin Calidad con `production.output.verify` (E-53, líneas 248, 1215, 1218, 1343, 3015). `quality/approvals.ts` declara un tipo de aprobación con `module: "production"` (`production.verification_loss`) |
| R-7 | Producción e Inventario leen tablas de Calidad | `production/close.ts`, `recipes.ts`, `reports.ts` leen `quality_inspection*` (E-43); `inventory/customer-returns.ts` y `production-batch.ts` leen `quality_inspection` (E-42, sin relación declarada) |
| R-8 | Inventario lee tablas de Compras sin relación declarada | `labels.ts` y `traceability.ts` leen `purchase_receipt` y `purchase_order` (E-41). `platform/catalog/products.ts` lee `purchase_order_line` y `purchase_receipt_line` (E-03): al mudar el catálogo a Inventario, se vuelve el mismo acoplamiento |
| R-9 | Integraciones de Producción dentro de Inventario | `outbound-waits.ts` escribe `production_request` (E-31); `issue.ts`, `outbound-waits.ts`, `production-batch.ts` leen tablas de Producción (E-40); `issue.ts` y `tasks.ts` bloquean `production_order` (E-32) |
| R-10 | El catálogo, los proveedores y la jerarquía viven en el núcleo | `platform/catalog` (2,910 líneas; lo importan 42 archivos de la app, 44 de módulos, 121 de pruebas y scripts), `platform/contacts` (587; 7 de la app, 1 del registro, 40 de pruebas y scripts) y `platform/locations` (3,729; 16 de la app, 62 de módulos, 8 del núcleo, 102 de pruebas y scripts) |
| R-11 | El núcleo usa el catálogo | `platform/search/run.ts` y `platform/contacts/suppliers.ts` importan `normalizeSearch` de `platform/catalog`. Si el catálogo pasa a un módulo, el núcleo no puede importarlo |
| R-12 | Rutas sin dueño de los módulos nuevos | `tests/modularity/routes.ts` solo conoce `core`, `console`, `site`, `inventory`, `purchasing`, `production`, `quality`. Tarimas, olas, empaque, reposición, traslados, almacenes, ubicaciones e indicadores figuran como Inventario o como su sección |
| R-13 | Pendientes de MOD-C1 asignados a MOD-C2 | ADR 0110, 14, «Quedan anotados»: sin ninguna fila de derecho de Almacén avanzado no se abren las pantallas de traslados aunque haya un borrador por cancelar (punto 11). Son cambios de comportamiento, no de lugar |

### 1.3 Qué escribe o bloquea cada «hoja» (R-3)

| Archivo (clase en la clasificación) | Escribe | Bloquea | ¿Se puede mover tal cual? |
| --- | --- | --- | --- |
| `facility-transfers.ts` (hoja) | `facility_transfer*`, **`stock_balance`, `stock_movement`, `stock_movement_line`** | `facility`, `location`, `product`, `facility_transfer` | No: escribe existencias directo (líneas 206–289, 1107, 1695, 2086) |
| `packing.ts` (hoja) | `container`, `container_event`, **`outbound_order`**, `outbound_pack_shortage` | `product`, `location`, `outbound_order` | No: cambia el estado de un pedido de Inventario |
| `waves.ts` (hoja) | `pick_wave`, `pick_wave_order` | `product`, `location`, **`outbound_order`**, `pick_wave` | No: bloquea pedidos; `wave-settle.ts` (gancho) también escribe `pick_wave` |
| `replenishment.ts` (hoja) | `replenishment_rule`, **`warehouse_task`** | `product`, `location` | No: crea tareas sin pasar por `createTask` |
| `cycle-counts.ts` (mixto) | `count_program`, **`stock_count`** | `count_program`, `location` | No, y además lo importa `counts.ts` |
| `slotting.ts`, `slotting-rules.ts`, `location-occupancy.ts`, `facility-transfer-pdf.ts` | Nada | Nada | Sí (solo leen; importan el motor por la segunda entrada) |
| `replenishment-rules.ts`, `facility-transfer-states.ts`, `wave-states.ts` | Nada (puros) | Nada | Solo si nadie de la base los importa: `facility-transfer-states` lo importan `search.ts` y `traceability.ts`; `replenishment-rules` lo importa `replenishment.ts` |

### 1.4 Documentos que no coinciden con el código

| Documento | Dice | El código |
| --- | --- | --- |
| `clasificacion-de-archivos.md` 3, `excepciones.md` E-56 | `index.ts` exporta 698 nombres | 878 |
| `clasificacion-de-archivos.md` 3 | «Hoja: nadie del núcleo de existencias lo importa» | Ver 1.3 y R-4: cinco hojas escriben tablas de Inventario, una escribe saldos |
| `clasificacion-de-archivos.md` 2.2 | `levels.ts` y `limits.ts` van a Almacén avanzado | `bootstrap.ts` (núcleo, «General» de toda empresa) importa `levels.ts`; `placement.ts` (gancho permanente P-1) usa `CAPACITY_MEASURES` y `scaleToTell` de `limits.ts`; `LOCATION_PARENTS` y `locationPath` los usan 19 y 23 archivos de Inventario respectivamente, 6 de otros módulos y 14 de la app |
| `clasificacion-de-archivos.md` 3 | `indicator-rules.ts` es «Analítica · motor» | Lo importan Producción y Calidad (R-5) |
| `dependencias.md` 2.0 c | Los ganchos de Almacén avanzado «pasan a `src/modules/warehouse` en MOD-C2» | `excepciones.md` P-1 dice que se quedan en Inventario para siempre |
| `dependencias.md` 2.0 c | E-32 «se retira en MOD-C2» | `excepciones.md` la hace permanente (P-3) |
| `responsabilidades.md` 3.7 | La prueba de frontera existe desde MOD-D1 y se endurece en C2 | No existe: ninguna prueba de `tests/modularity` menciona `quality_inspection_answer`, `quality_inspection_defect` ni las columnas de criterio |
| `excepciones.md` E-02 | `hierarchy.ts` lee `production_request` | No lo lee; `exceptions.ts` lista `container`, `production_order`, `stock_balance`, `stock_count` |
| `etapas.md` MOD-C2 | Aceptación «T1 solo con P-1 a P-8» | Inalcanzable sin MOD-B2: E-01, E-04, E-06, E-10 a E-13, E-17, E-18, E-20, E-21, E-23, E-30, E-34, E-51 y E-60 son de MOD-B2, que no tiene fecha |
| `etapas.md` MOD-C2, ADR 0110 sección 11 | «Solo de lugar y de dueño» | Incluye los orígenes «recibido» y «devuelto» y el puerto de criterios, que son código nuevo (sin cambiar lo que hace la aplicación) |

## 2. Qué está involucrado

### 2.1 Módulos y servicios

| Área | Hoy | Qué toca MOD-C2 |
| --- | --- | --- |
| `src/modules/inventory` | Base, ganchos, hojas, analítica e integraciones juntas | Segunda entrada (`engine.ts`); salen las hojas de solo lectura y el motor de presentación de indicadores; entra el catálogo y el núcleo de la verificación; las integraciones van a una subcarpeta |
| `src/modules/warehouse` | Contrato | Recibe `slotting*`, `location-occupancy`, `facility-transfer-pdf`, `warehouse-open-work` y, según C2-3, más |
| `src/modules/analytics` | Contrato | Recibe la presentación, la comparación y el archivo de indicadores (`indicator-headline`, `indicator-export`), según C2-8 |
| `src/modules/quality` | Planes, defectos, verificación completa | Se queda con planes, defectos, muestreo, evidencia obligatoria, cuarentena y `quality.loss`; implementa el puerto de criterios |
| `src/modules/production` | Lee `quality_inspection*` | Lee la verificación por Inventario; declara su tipo `production.verification_loss` |
| `src/modules/purchasing` | — | Recibe `platform/contacts`; implementa el origen «recibido» y las aportaciones de etiquetas y rastreo (E-41) |
| `src/modules/registry` | Entrega `producedOrigin`, `makeToOrder`, rondas, avisos, búsqueda, ajustes | Entrega además los puertos nuevos y toma de `@/modules/warehouse` y `@/modules/analytics` lo que hoy toma de Inventario |
| `src/platform/catalog` | Núcleo | A `src/modules/inventory/catalog/`; `normalizeSearch` baja a `src/lib` |
| `src/platform/contacts` | Núcleo | A `src/modules/purchasing` |
| `src/platform/locations` | Núcleo | Se parte según C2-9 |
| `src/platform/search` | Importa `normalizeSearch` del catálogo | Lo importa de `src/lib` |

### 2.2 Rutas (`src/app`)

Ninguna dirección cambia (los avisos y la bitácora guardan enlaces). Solo
cambian importaciones y, según C2-11, el dueño en `routes.ts`.

| Rutas | Importa hoy | Después |
| --- | --- | --- |
| `inventario/reubicaciones`, `inventario/reposicion`, `ubicaciones` (ocupación), `movimientos/traslados/[id]` (PDF por `api/movimientos`) | `@/modules/inventory` | `@/modules/warehouse` para lo movido |
| `inventario/indicadores`, `conteos/exactitud`, `produccion/indicadores`, `calidad/indicadores`, `api/exportaciones/[tipo]` (tipo `indicadores`) | Inventario, Producción, Calidad | Más `@/modules/analytics` |
| `calidad/verificar`, `calidad/verificaciones`, `produccion/reportes/[id]`, `pedidos/devoluciones/[id]` | `@/modules/quality` y el registro | `@/modules/inventory` para el documento; Calidad para criterios |
| 42 rutas con catálogo, 7 con proveedores, 16 con ubicaciones | `@/platform/*` | `@/modules/inventory`, `@/modules/purchasing` o lo que decida C2-9 |
| `api/v1/_routes/inventory.ts` | Índice de Inventario | Sin cambio (no ofrece nada avanzado, de indicadores ni del motor) |

### 2.3 Permisos

Ningún permiso cambia de nombre ni de roles (`baseline/permissions.txt` y
`role-permissions.txt` deben quedar idénticos). Lo que cambia es **quién los
nombra**: si el núcleo de la verificación pasa a Inventario, Inventario
tendría que nombrar `quality.inspection.*`, `quality.lot.release` y
`production.output.verify`. Propuesta (C2-7): que los entreguen los puertos
de origen y de criterios, y que T1 gane una regla «un módulo no nombra
permisos de otro módulo fuera de su contrato o de una lista».

### 2.4 Tablas

**Sin cambios de esquema.** Lo que cambia es el área de cada tabla en
`scripts/data-model.mjs`, que es de donde `source-scan.ts` (`MODEL_OWNERS`)
saca el dueño que usa T1. Hoy ninguna tabla es de `warehouse` ni de
`analytics`.

| Tablas | Área hoy | Propuesta | Efecto en T1 |
| --- | --- | --- | --- |
| `quality_inspection`, `quality_inspection_result` | `quality` | Inventario (`responsabilidades.md` 3.4) | Desaparecen E-42 y E-43; Calidad leería una tabla de su dependencia (permitido) |
| `quality_inspection_answer`, `quality_inspection_defect`, `quality_plan*`, `quality_defect*` | `quality` | Sin cambio | — |
| `contact` | `contacts` | Compras | Desaparece E-14; `custom_field_value.contactId` es llave foránea del núcleo y no es acceso por código |
| `product`, `product_category`, `product_brand`, `unit`, `product_presentation`, `presentation_version` | `catalog` | Inventario | Se vuelven visibles E-02 (`hierarchy.ts` lee `product`, `product_category`) y E-05 (`automations/rules.ts` lee `product_category`); y **12 candados de `product`** en Producción (`close`, `orders`, `reports`, `requests`, `scrap`), Compras (`suggestions`) y Calidad (`inspections`, `plans`) pasan a ser candados sobre tabla de otro módulo (C2-5) |
| `facility_transfer*`, `count_program`, `replenishment_rule`, `pick_wave*`, `container*` | Inventario | Sin cambio en C2 (C2-3) | Si pasaran a `warehouse`, `search.ts`, `traceability.ts`, `tasks.ts`, `shipments.ts` y `wave-settle.ts` de Inventario las leerían o escribirían sin depender de Almacén avanzado |
| `facility`, `location`, `location_level`, `location_capacity`, `location_restriction` | `locations` | Sin cambio (C2-9) | — |

### 2.5 Dependencias entre módulos

No cambia ningún contrato (`contracts.int.test.ts` y `dependencias.md`
quedan igual). Los puertos nuevos siguen el patrón de `MakeToOrder` y
`ProducedOrigin`: la interfaz la define Inventario, la implementa el otro
módulo y la entrega `src/modules/registry`. Ninguno da permisos ni se ofrece
por la API.

| Puerto | Define | Implementa | Quita |
| --- | --- | --- | --- |
| `ProducedOrigin` (existe, ADR 0110 4) | Inventario | Producción | Se amplía con el permiso con que se verifica sin Calidad y con lo que hoy leen `production-batch.ts` (E-40, E-42) |
| `ReceivedOrigin` (nuevo) | Inventario | Compras | E-45 |
| `VerificationCriteria` (nuevo) | Inventario | Calidad | Que Inventario nombre o lea planes, respuestas, defectos y permisos de Calidad |
| `MakeToOrder` (existe) | Inventario | Producción | E-31 con un método para retirar la solicitud |
| Aportación de etiquetas y rastreo de Compras (nuevo) | Inventario | Compras | E-41 |
| Aportación de indicadores (nuevo, C2-8) | Inventario | Inventario, Producción, Calidad, Almacén avanzado | Que Analítica lea tablas (decisión 3 del fundador) |

## 3. Riesgos por combinación de módulos

Las 32 combinaciones son Inventario más cualquier subconjunto de Almacén
avanzado (W), Analítica (A), Compras (C), Producción (P) y Calidad (Q).
Riesgo de MOD-C2 por combinación: lo que cambia de lugar y que esa
combinación ejerce.

### 3.1 Combinaciones críticas

| Combinación | Qué puede romperse | Por qué |
| --- | --- | --- |
| Inventario solo | Nada nuevo debería aparecer, pero un `import` de Inventario hacia Almacén avanzado o Analítica no compila o rompe T1 | R-4 obliga a sacar `todayCountsWhere`, `shiftDay`, `abcClassesOf`, la fuente `TR-` y el archivo de indicadores de la base |
| I + P (sin Q) | Verificar lo producido, sus pérdidas (`production.verification_loss`), cancelar verificaciones | E-53: el servicio pasa de Calidad a Inventario y el permiso lo entrega el puerto |
| I + Q (sin P ni C) | Verificar lo devuelto y «otro»; liberar cuarentena | Pasan por el documento movido y por el puerto de criterios |
| I + C + Q | Verificar con plan lo recibido | Origen «recibido» nuevo (E-45) |
| I + P + Q | Etapa «Verificación» del lote, `quality.loss`, aviso a quien reportó, cierre de la orden | Toca a la vez el puerto de origen, el de criterios y la lectura de Producción (E-43) |
| I + C + P + Q (+W) | Recepción con inspección, devolución al proveedor desde `INSPECTION`, verificación y acomodo | Combina cuatro puertos dentro de una transacción con candados |
| Quitar Q con verificaciones abiertas | Cancelarlas (`cancelPermissionOf`) y vencer su solicitud de pérdidas | El código de cancelación se muda; hoy `tests/quality/module-guard` lo cubre desde Calidad |
| Quitar P con lotes esperando etapas | «Otro» toma producido que espera (anotado en ADR 0110 14) | No se arregla en C2; no debe empeorar |
| I + W (sin C ni P) | Reubicaciones, ocupación, PDF del traslado | Cambian de módulo; la segunda llave sigue en los puntos de creación |
| W vencido o quitado con trabajo abierto | Congelar: recibir un traslado, terminar un empaque, entregar un acomodo, aplicar un conteo | `warehouse-key.int.test.ts` (19 puntos) debe seguir igual; los puntos no cambian de archivo si se acepta C2-3 A |
| I + A (sin W) | Indicadores sin zonas ni acomodo | Se mueve la presentación; la regla de zonas está en `indicators.ts` |
| A vencida (`whenLapsed: "closed"`) | Indicadores y archivo deben seguir cerrados | El tipo `indicadores` del archivo pasa por el registro |
| I + A + P / I + A + Q | Indicadores de producción y calidad | Hoy los calcula cada módulo con `indicator-rules.ts` (R-5) |

Las demás combinaciones solo cambian importaciones y las cubre el barrido
de `combinations.int.test.ts`.

### 3.2 Riesgos por canal

| Canal | Riesgo | Dónde se vigila |
| --- | --- | --- |
| Trabajos (`registry/jobs.ts`) | Ningún manejador es de Almacén avanzado; los de verificación no existen | Suite de cada módulo |
| Rondas (`registry/rounds.ts`) | `inventory.replenishment` y `inventory.cycle_counts` (módulo `warehouse`) cambian de dónde se importan si se mueven sus archivos; **el nombre no cambia** (`KEPT_KEYS_OF_MOD_C1`) | `contracts.int.test.ts`, `warehouse-key.int.test.ts` |
| API (`/api/v1`) | No ofrece nada que se mueva; el riesgo es que una ruta empiece a importar la segunda entrada | Regla de ESLint nueva y `api.int.test.ts` |
| Avisos | `inventory.transfer_incoming` y `inventory.transfer_differences` son de `warehouse` con prefijo `inventory`; `production.output_verified` lo manda el puerto. Las claves no cambian (filas guardadas y preferencias) | `contracts.int.test.ts`, `notifications.int.test.ts` |
| Búsqueda | Fuente `inventory.facility_transfer` dentro de `inventory/search.ts`; si `facility-transfers.ts` se queda en Inventario no se mueve | `global-search.int.test.ts` |
| Aprobaciones | `qualityApprovalTypes(puerto)` arma hoy `quality.loss` y `production.verification_loss`; `applyApprovedLoss` se muda | `tests/quality/inspections`, `approvals.int.test.ts` |
| Procesos | `production.batch` ya está en Inventario; la operación «Verificación» la completa el documento movido | `processes.int.test.ts`, `case-5-5.int.test.ts` |
| Pantallas | Ninguna dirección cambia; un enlace a una ruta de otro módulo debe seguir junto a su comprobación | `architecture.int.test.ts` (rutas), `navigation.int.test.ts` |
| Candados | Mover código que bloquea no debe cambiar el orden (ADR 0074). Los puertos corren dentro de la transacción de la verificación | `tests/server/lock-order.int.test.ts` |
| Línea base | Un nombre que pasa de `inventory` a `warehouse` en `baseline/exports.txt` y `guarded-services.txt` **cuenta como desaparecido** | `baseline.int.test.ts` (C2-10) |

## 4. Pruebas que faltan

Todas de integración contra MySQL real salvo las de detección estática.
Ninguna prueba existente se elimina ni se debilita; las que cambian solo
cambian su importación.

### 4.1 Nuevas

| # | Prueba | Dónde | Por qué |
| --- | --- | --- | --- |
| P-a | **Frontera Inventario–Calidad** (`responsabilidades.md` 3.7): ningún archivo de Inventario lee ni escribe `quality_plan*`, `quality_defect*`, `quality_inspection_answer`, `quality_inspection_defect`, ni nombra las columnas `byQuality`, `planVersionId`, `sampling`, `checkedQuantity` fuera de lo que entrega el puerto; ningún archivo de Calidad escribe saldos, movimientos, retenciones ni `quality_inspection_result`. Con su caso de comprobación (un archivo temporal que la hace fallar) | `architecture.int.test.ts` | Los documentos la daban por existente |
| P-b | **`src/app` no importa la segunda entrada** de ningún módulo, de ninguna forma (estática, dinámica, de tipos) | `architecture.int.test.ts` y casos nuevos en `scripts/verify-boundaries.mjs` | Criterio de aceptación de `etapas.md` |
| P-c | **Ningún nombre se pierde al mover**: la unión de los nombres exportados por todos los módulos (índices y segundas entradas) contiene la de la línea base | `baseline.int.test.ts` | Hace segura la regeneración por C2-10 |
| P-d | **Servicios de verificación por combinación**: con I, I+P, I+Q, I+C+Q, I+P+Q, cada servicio del documento rechaza o atiende exactamente como hoy (mismos `reason`, mismos permisos); sin P ni Q todo rechaza | `tests/inventory/verification-modules.int.test.ts` | Al mudarse, `combinations.int.test.ts` y `tests/quality/module-guard` dejan de cubrirlos (barren por módulo dueño) |
| P-e | **Compatibilidad histórica de verificaciones** (3.5): con datos escritos por el código anterior (abiertas, decididas, canceladas, con pérdidas pendientes, con fotos), después del movimiento se leen igual y las abiertas se deciden igual; `reconcileStock` y `reconcileValue` vacíos | `tests/inventory/verification-history.int.test.ts` | Criterio de `etapas.md` |
| P-f | **Puerto «recibido»**: vacío, real, multiempresa con ids de otra empresa, solo lectura (filas antes y después), y registro de consultas (`WMS_QUERY_EVENTS=1`): con el puerto vacío, Inventario no ejecuta sentencias sobre tablas de Compras | `tests/inventory/received-origin.int.test.ts` | Misma vara que `tests/quality/produced-origin.int.test.ts` |
| P-g | **Puerto de criterios**: sin Calidad no se piden respuestas ni defectos; con Calidad, mismas respuestas, defectos, muestreo y foto obligatoria; la escritura de criterios ocurre en la misma transacción y se revierte con ella | `tests/quality/criteria-port.int.test.ts` | Toca la transacción de la decisión |
| P-h | **Aislamiento de los puertos nuevos**: dos empresas creadas a la vez; ningún método devuelve nada de la otra | En P-f y P-g | Multiempresa |
| P-i | **Detector de relaciones y SQL directo** ampliado de Calidad→Producción a Inventario→Compras e Inventario→Calidad | `architecture.int.test.ts` (`reachesInto`) | Hoy solo vigila Calidad→Producción |
| P-j | **Analítica no lee tablas** (decisión 3 del fundador): ningún archivo de `src/modules/analytics` llama un modelo, `lockRows` ni SQL directo | `architecture.int.test.ts` | Se cumple hoy porque está vacía |
| P-k | **Rutas con dueño `warehouse` y `analytics`**, y su comprobación de módulo o permiso (según C2-11) | `routes.ts`, `architecture.int.test.ts` | R-12 |
| P-l | **Candados de producto por función de Inventario** (si C2-5 = C): ningún módulo llama `lockRows(tx, "product", …)` fuera de Inventario | `architecture.int.test.ts` | Hace verificable la decisión |

### 4.2 Existentes que se amplían

| Prueba | Qué se agrega |
| --- | --- |
| `tests/modularity/exceptions.ts` y `excepciones.md` | Bajan E-14, E-15, E-33, E-41, E-42, E-43, E-45, E-53, E-56 y, según decisiones, E-31, E-40. Las que se vuelven visibles al mudar el catálogo (E-02, E-03, E-05) se documentan antes del commit que las destapa |
| `tests/server/lock-order.int.test.ts` | Decidir una verificación con los tres puertos reales contra: reversa del reporte, recepción, devolución de cliente, cambio de estado y desecho de la misma casilla |
| `combinations.int.test.ts` | Recorridos de I+Q, I+C+Q e I+P+Q que verifican y concilian, y las 32 combinaciones sin 500 en pantallas de verificación |
| `warehouse-key.int.test.ts` | Sin cambio de casos; debe pasar idéntico después de cada movimiento de Almacén avanzado |
| `analytics.int.test.ts` | Las cifras de las cuatro pantallas y del archivo son las mismas antes y después (mismo escenario, comparación exacta) |
| `tests/quality/inspections.int.test.ts`, `without-production.int.test.ts`, `produced-origin.int.test.ts` | Solo cambian importaciones; deben pasar sin tocar una afirmación |
| `tests/isolation/two-companies.int.test.ts`, `server-actions.int.test.ts` | Las acciones de verificación con su nuevo servicio |
| `tests/docs/data-model.int.test.ts` | Pasa con el área nueva de cada tabla movida y `modelo-de-datos.md` regenerado |
| `scripts/verify-boundaries.mjs` | Casos: un módulo importa la segunda entrada de otro (permitido); la app la importa (error); un módulo importa un archivo interno que no es entrada (error) |

## 5. Esquema y migraciones

| Cambio | ¿Hace falta? | Razón |
| --- | --- | --- |
| Tablas, columnas, índices, `CHECK`, disparadores | **No** | Todo se resuelve en el código y en `scripts/data-model.mjs` |
| Mover las columnas de criterio fuera de `quality_inspection` | No (P-7) | Se presenta como alternativa C de C2-6, no recomendada: sería una tabla nueva con copia de datos y riesgo para `volver` |
| Área de cada tabla en `scripts/data-model.mjs` | Sí, documental | Cambia `MODEL_OWNERS` y `modelo-de-datos.md` (`npm run docs:modelo`); no toca la base |
| Migraciones de datos | No | Claves de ajustes, avisos, rondas, fuentes de búsqueda, tipos de aprobación, propósitos de archivo, fuentes de retención y direcciones no cambian |
| Ubicaciones de sistema sin nivel (E-55) | No en C2 | D-8 lo pospuso; relajar `location_general_check` arriesga `volver` |

Si alguna subetapa resultara necesitar esquema, se detiene y se consulta;
lo aprobado sería solo de expansión.

## 6. Plan por subetapas

Reglas comunes: un commit por movimiento; en un commit de movimiento el
diff es solo de rutas e importaciones (`git diff -M` muestra renombres al
100 % o, si se parte un archivo, el mismo código repartido); un commit de
puerto va aparte y cambia código sin cambiar lo que hace la aplicación;
`npm run check` y `npm run build` en cada commit; CI al cerrar cada
subetapa; revisor independiente donde se indica; cada subetapa con su
informe y aprobación antes de la siguiente. Reversión: `git revert` del o
los commits, en orden inverso; ninguna subetapa deja datos que revertir.

### C2-0 · Red de seguridad (solo pruebas y documentos)

| | |
| --- | --- |
| Archivos | `tests/modularity/*` (P-a, P-b preparada, P-c, P-i, P-j, P-k preparada), `tests/inventory/verification-modules.int.test.ts` (P-d, hoy contra Calidad), `verification-history.int.test.ts` (P-e con datos del código actual); corrección de los documentos de 1.4 |
| Depende de | Aprobación del plan y de C2-1, C2-2 |
| Riesgos | Destapar defectos: se registran en `defectos.md`, no se corrigen aquí |
| Aceptación | Suite completa y pruebas nuevas en verde en local y CI; P-a con su caso de comprobación falla al introducir el acceso prohibido; ningún archivo de `src/` cambia |
| Reversión | Borrar las pruebas nuevas |

### C2-A · Utilidades compartidas al lugar que les toca

| | |
| --- | --- |
| Archivos | `normalizeSearch` de `platform/catalog` a `src/lib` (lo usan `platform/search/run.ts`, `platform/contacts/suppliers.ts` y el catálogo); `shiftDay` de `cycle-counts.ts` a `calendar-day.ts`; `todayCountsWhere` y `abcClassesOf` a un archivo de la base (`count-schedule.ts`) que `cycle-counts.ts` reexporta; `indicator-rules.ts` según C2-8 |
| Depende de | C2-0 |
| Riesgos | Bajo: funciones puras o de lectura; cambia el archivo, no el cuerpo |
| Pruebas | Suite completa; `indicator-rules.test.ts`, `abc-rules.test.ts` sin cambios de afirmaciones |
| Aceptación | R-4 y R-11 resueltos: ningún archivo de la base importa `cycle-counts.ts`; el núcleo no importa `platform/catalog` |
| Reversión | Revertir |

### C2-B · Dos entradas de Inventario (E-56)

| | |
| --- | --- |
| Archivos | `inventory/engine.ts` nuevo con los 97 nombres que solo usan módulos (y los 6 compartidos quedan en las dos); `index.ts` deja de exportarlos; importaciones de Compras, Producción, Calidad y el registro; `eslint.config.mjs` (la política de `module` admite `engine.ts` de otro módulo; la de `app` solo `index.ts`); `verify-boundaries.mjs`; la regla «no module is imported by a file other than its index» admite la segunda entrada solo desde módulos; `tests/setup/modules.ts` (`MODULE_EXPORTS` incluye la segunda entrada) |
| Depende de | C2-A; C2-10 |
| Riesgos | Medio: toca la regla de ESLint y la prueba de importaciones. Un nombre que una pantalla usa por error en el motor deja de compilar: hoy no hay ninguno |
| Pruebas | P-b activa; `lint:boundaries` con los casos nuevos; P-c |
| Aceptación | E-56 resuelta; P-b y P-c en verde; ninguna pantalla cambia; línea base regenerada solo por la mudanza de nombres |
| Reversión | Revertir |

### C2-C · Proveedores a Compras (E-14)

| | |
| --- | --- |
| Archivos | `platform/contacts/*` → `src/modules/purchasing/contacts/`; `purchasing/index.ts`; 7 rutas de la app, `registry/demo.ts`, scripts y pruebas; `scripts/data-model.mjs` (`Contact` al área de Compras); `docs/arquitectura/modulos/` |
| Depende de | C2-A |
| Riesgos | Bajo. `custom-fields` sigue nombrando `purchasing.supplier.read` (E-17, MOD-B2). La faceta «cliente» queda sin consumidor (C2-12) |
| Pruebas | Suite de Compras, `custom-fields.int.test.ts`, P-c |
| Aceptación | E-14 sale de `exceptions.ts` y del documento; `contact` es de Compras en `modelo-de-datos.md`; ninguna regla cambia |
| Reversión | Revertir |

### C2-D · Catálogo a Inventario (E-15)

| | |
| --- | --- |
| Archivos | `platform/catalog/*` → `src/modules/inventory/catalog/`; índice y segunda entrada de Inventario; 42 rutas, 44 archivos de módulos, unos 120 de pruebas y scripts; `scripts/data-model.mjs` (seis tablas al área de Inventario); según C2-5, `lockProducts` en la segunda entrada y los 12 sitios que bloquean `product` |
| Depende de | C2-B, C2-5 |
| Riesgos | Alto por volumen (unos 200 archivos). Se destapan E-02 (producto y categoría), E-03 (Compras) y E-05 como accesos del núcleo o de Inventario a tablas de otro: hay que registrarlas antes (no son nuevas, son las que `excepciones.md` dice que «no ve todavía»). Los candados de producto no cambian de orden |
| Pruebas | Suite completa; `lock-order.int.test.ts`; P-l si C2-5 = C; `navigation.int.test.ts` |
| Aceptación | E-15 resuelta; E-02, E-03 y E-05 con sus entradas visibles y documentadas; ningún candado nuevo ni cambio de orden (revisión por diff de `lockRows`) |
| Reversión | Revertir |

### C2-E · Hojas de solo lectura a Almacén avanzado

| | |
| --- | --- |
| Archivos | `slotting.ts`, `slotting-rules.ts`, `location-occupancy.ts`, `facility-transfer-pdf.ts`, `warehouse-open-work.ts` → `src/modules/warehouse/`; `warehouse/index.ts`; `registry/open-work.ts`; rutas de reubicaciones, ubicaciones y el PDF del traslado. Lo demás de Almacén avanzado se queda en Inventario según C2-3 |
| Depende de | C2-B |
| Riesgos | Bajo: no escriben. `acceptSlottingSuggestion` crea una tarea con `createTask` (motor): pasa a llamarla por la segunda entrada |
| Pruebas | `slotting.int.test.ts`, `warehouse-key.int.test.ts`, P-c, combinaciones con y sin W |
| Aceptación | Los archivos movidos no llaman `create`, `update`, `delete` ni `lockRows` sobre tablas de Inventario (T1 sin entradas nuevas); misma lista de servicios que rechazan sin el módulo (con la mudanza de clave aprobada en C2-10) |
| Reversión | Revertir |

### C2-F · Presentación de indicadores a Analítica

| | |
| --- | --- |
| Archivos | Según C2-8: `indicator-headline.ts`, `indicator-export.ts` y la comparación con el periodo anterior → `src/modules/analytics`; el cálculo (`indicators.ts`, `count-accuracy.ts`, `production/indicators.ts`, `quality/indicators.ts`) se queda en su módulo y se aporta por el registro; el tipo `indicadores` de `inventory/exports.ts` se entrega por el registro; las cuatro pantallas y `api/exportaciones/[tipo]` |
| Depende de | C2-A, C2-B, C2-8 |
| Riesgos | Medio: toca el guard de Analítica (`whenLapsed: "closed"`) y una exportación. Revisor independiente (permisos) |
| Pruebas | `analytics.int.test.ts` ampliada (mismas cifras), `indicators.int.test.ts`, `dashboards.int.test.ts` (mismo tope de consultas: 68 y 54), P-j |
| Aceptación | Analítica no lee tablas; cerrada al vencer igual que hoy; las cifras y el archivo son idénticos en el mismo escenario |
| Reversión | Revertir |

### C2-G · Verificación básica a Inventario (E-33, E-42, E-43, E-45, E-53)

La subetapa de mayor riesgo. Mueve código que escribe existencias:
revisor independiente obligatorio (permisos, existencias y candados).

| Paso | Qué | Tipo de commit |
| --- | --- | --- |
| G1 | `scripts/data-model.mjs`: `QualityInspection` y `QualityInspectionResult` al área de Inventario; P-a ajustada a la frontera de columnas (C2-6) | Documental + prueba |
| G2 | Puerto `ReceivedOrigin` en Inventario, implementado en Compras; Calidad lo usa en lugar de leer `purchase_receipt_line` | Puerto |
| G3 | Puerto `VerificationCriteria` en Inventario, implementado en Calidad, con los permisos y la foto obligatoria (C2-7) | Puerto |
| G4 | `ProducedOrigin` ampliado con el permiso de verificar sin Calidad y con lo que lee `production-batch.ts` | Puerto |
| G5 | Mover el núcleo de `quality/inspections.ts`, `inspection-rules.ts` (cantidades) e `inspection-states.ts` a `inventory/verification*.ts`, con el reparto de `responsabilidades.md` 3.2; `judgeAnswer` y `sampleSize` se quedan en Calidad | Movimiento (código repartido, sin cambios de cuerpo salvo las llamadas a los puertos ya introducidas en G2–G4) |
| G6 | Tipos de aprobación: `quality.loss` lo declara Calidad y `production.verification_loss` Producción; los dos llaman a `applyApprovedLoss` del motor de Inventario | Movimiento |
| G7 | Producción lee la verificación por Inventario (`reportVerifications`, conciliación del cierre, recetas); pantallas de `calidad/verificar`, `calidad/verificaciones`, `produccion/reportes/[id]` y devoluciones | Importaciones |

| | |
| --- | --- |
| Depende de | C2-B, C2-6, C2-7 |
| Riesgos | Alto: candados de la decisión (producto → casilla y destinos → devolución → verificación → capacidad → tareas → progreso → archivos), idempotencia (`startKey`, `decideKey`), retenciones con fuente `quality_inspection`, solicitudes pendientes con clave `quality_inspection:<id>:loss`, compatibilidad histórica |
| Pruebas | P-a, P-d, P-e, P-f, P-g, P-h, P-i; `tests/quality/*` sin tocar afirmaciones; `lock-order.int.test.ts` ampliada; `case-5-5`, `close.int.test.ts`, `make-to-order.int.test.ts`, `customer-returns.int.test.ts`, `receipts.int.test.ts` |
| Aceptación | E-33, E-42, E-43, E-45 y E-53 fuera de `exceptions.ts`; P-a en verde; P-e en verde con datos del código anterior; mismos textos, motivos de rechazo, avisos, bitácora y direcciones; `reconcileStock` y `reconcileValue` vacíos en todos los recorridos; revisor sin hallazgos abiertos |
| Reversión | Revertir G7 a G1 en orden inverso. Datos: ninguno; las verificaciones escritas por el código nuevo son filas idénticas a las del anterior |

### C2-H · Integraciones de Producción y Compras dentro de Inventario

| | |
| --- | --- |
| Archivos | `production-entry.ts`, `production-batch.ts`, `issue.ts`, `outbound-waits.ts`, `wait-states.ts`, `receipt-entry.ts`, `return-exit.ts` → `src/modules/inventory/integrations/`; `MakeToOrder` gana el método para retirar una solicitud (E-31); según C2-13, puerto para las lecturas de E-40; aportación de Compras para `labels.ts` y `traceability.ts` (E-41) |
| Depende de | C2-B, C2-13 |
| Riesgos | Medio-alto: `outbound-waits.ts` y `issue.ts` corren con candados (pedido → tareas; orden de producción en las tareas `ISSUE`, P-3). Revisor independiente |
| Pruebas | `make-to-order.int.test.ts`, `orders.int.test.ts`, `reports.int.test.ts`, `labels.int.test.ts`, `traceability.int.test.ts`, `lock-order.int.test.ts`, P-i ampliada a Inventario→Producción |
| Aceptación | E-31 y E-41 fuera de la lista; E-40 fuera o convertida en permanente según C2-13; E-32 queda como P-3 y los documentos lo dicen igual en todas partes |
| Reversión | Revertir commit por commit |

### C2-I · Rutas, dueños y pantallas de los módulos nuevos

| | |
| --- | --- |
| Archivos | `tests/modularity/routes.ts` (dueños `warehouse` y `analytics`; `calidad/verificar` y `calidad/verificaciones` a Inventario); las pantallas que según C2-11 deban comprobar su módulo; `baseline/routes.txt` si cambia el dueño |
| Depende de | C2-E, C2-F, C2-G, C2-11 |
| Riesgos | Medio: una comprobación de módulo mal puesta esconde trabajo empezado (congelar) |
| Pruebas | P-k; `navigation.int.test.ts`; `warehouse-key.int.test.ts` (congelar) |
| Aceptación | Toda ruta tiene dueño; cada pantalla de W y A comprueba su módulo o un permiso suyo sin esconder lo empezado |
| Reversión | Revertir |

### C2-J · Partir `platform/locations` (según C2-9)

| | |
| --- | --- |
| Archivos | Recomendado: solo las escrituras de la jerarquía y de los almacenes (`createLocation`, `editLocation`, `moveLocation`, `archiveLocation`, `restoreLocation`, `saveLocationLevels`, `setLocationLimits`, `setStagingLocation`, `createFacility`, `updateFacility`, `archiveFacility`, `reactivateFacility`) a `src/modules/warehouse`. Se quedan en el núcleo `bootstrap`, `scope`, `facility-lock`, `staging`, `transit`, `production-area`, `locations`, la lectura del árbol (`listLocations`, que usan `labels.ts` y `setup-rules.ts` de Inventario), `activeFacilityOf`, `switchFacility`, `listFacilities` y las reglas puras de `levels.ts` y `limits.ts` |
| Depende de | MOD-B2 (aportación de «qué impide archivar») o C2-9 B |
| Riesgos | Alto: `refuseWhatStaysOpen` y `refuseOpenProductionOrders` corren con todos los almacenes bloqueados (ADR 0074, 0077, 0088). Moverlos antes de MOD-B2 convierte E-01 y E-02 en lecturas de Almacén avanzado sobre tablas de Compras, Producción y Calidad, que solo integra |
| Pruebas | `archived-facility.int.test.ts`, `location-limits.int.test.ts`, `lock-order.int.test.ts`, `warehouse-key.int.test.ts`, `organization-creation-concurrency.int.test.ts` |
| Aceptación | E-16 resuelta; O-1 resuelto (leer «General» no exige Inventario); ningún cambio de candados |
| Reversión | Revertir |

### C2-K · Cierre

Documentos (`clasificacion-de-archivos.md`, `excepciones.md`,
`dependencias.md`, `responsabilidades.md`, módulos de
`docs/arquitectura/modulos/`, `agregar-un-modulo.md`, `CHANGELOG.md`,
`AGENTS.md` por quien integra) e informe `informe-mod-c2.md` con cada
excepción que bajó, las que quedan y por qué.

### Orden y por qué

C2-0 → C2-A → C2-B → C2-C → C2-E → C2-F → C2-D → C2-G → C2-H → C2-I →
C2-J (o fuera de C2) → C2-K.

Primero la red y lo que no escribe; después lo que solo cambia importaciones
masivas; al final lo que escribe existencias y lo que corre con candados.
C2-D va después de C2-E y C2-F para que el diff masivo del catálogo no se
mezcle con los movimientos de módulos nuevos, y antes de C2-G porque la
verificación usa `parseQuantity`.

## 7. Criterios de «MOD-C2 terminada»

1. Cada subetapa aprobada tiene su commit o commits, con el diff de los de
   movimiento limitado a rutas e importaciones (renombres al 100 % o código
   repartido sin cambios).
2. `tests/modularity/exceptions.ts` no tiene E-14, E-15, E-33, E-41, E-42,
   E-43, E-45, E-53 ni E-56, más E-16 si se hace C2-J y E-31 y E-40 según
   C2-13. Las que quedan son P-1 a P-8 más las marcadas «B2» (o solo P-1 a
   P-8 si MOD-B2 se hizo antes; C2-1).
3. La prueba de frontera Inventario–Calidad (P-a) existe y pasa, con su caso
   de comprobación.
4. Ninguna pantalla, ruta de la API ni componente importa la segunda entrada
   de un módulo (P-b), y ESLint lo impide.
5. `src/modules/warehouse` y `src/modules/analytics` no escriben ni bloquean
   tablas de otro módulo; Analítica no lee tablas (P-j).
6. Ningún archivo de Inventario importa Almacén avanzado ni Analítica; el
   núcleo no importa módulos (ya fijado).
7. La unión de nombres exportados no perdió ninguno (P-c); permisos, roles,
   tablas y rutas de la línea base, idénticos.
8. Verificaciones anteriores al cambio se leen igual y las abiertas se
   deciden igual (P-e); mismas claves de retención, de aprobación, de
   propósito de archivo y mismas direcciones.
9. Las 32 combinaciones pasan el barrido y sus recorridos, con
   `reconcileStock` y `reconcileValue` vacíos; `warehouse-key.int.test.ts`
   pasa sin cambios de casos.
10. `lock-order.int.test.ts` pasa con las carreras nuevas; ningún cambio en
    el orden de candados.
11. Ninguna prueba se eliminó ni se debilitó; el número de pruebas no baja.
12. `npm run check`, `npm run build` y CI en verde sobre el commit final;
    revisor independiente sin hallazgos abiertos en C2-D, C2-F, C2-G y
    C2-H.
13. Los documentos de la sección 1.4 dicen lo mismo que el código.

## 8. Decisiones del fundador antes de implementar

| # | Decisión | Alternativas | Recomendación |
| --- | --- | --- | --- |
| C2-1 | MOD-B2 no tiene fecha y la aceptación de MOD-C2 pide «T1 solo con P-1 a P-8», que exige MOD-B2 | A: hacer MOD-B2 antes de MOD-C2. B: redefinir la aceptación de C2: bajan las excepciones de C2 y las de B2 se quedan hasta MOD-B2. C: unir las dos etapas | **B.** Mantiene C2 en «lugar y dueño» y no mezcla permisos del núcleo con movimientos de archivos |
| C2-2 | Alcance: movimientos puros o también puertos | A: C2 solo movimientos; los puertos (recibido, criterios, retiro de solicitudes, Compras en etiquetas y rastreo) en otra etapa. B: puertos dentro de C2 en commits propios, sin cambiar lo que hace la aplicación, con revisor | **B.** Sin los puertos la verificación no se puede mover sin crear excepciones nuevas, que la regla prohíbe |
| C2-3 | Las «hojas» que escriben tablas de Inventario (`facility-transfers`, `packing`, `waves`, `replenishment`, `cycle-counts`) | A: se quedan en Inventario como ganchos (amplía P-1 con su justificación) y solo se mueven las de solo lectura. B: Inventario expone funciones del motor para cada escritura (saldos del traslado, estado del pedido al empacar, tareas de reposición, conteos generados, candado de pedidos de la ola) y las hojas se mueven. C: pasar sus tablas a Almacén avanzado | **A en MOD-C2.** B toca el núcleo de existencias (regla de todas las etapas) y la regla de candados; C hace que la base (`search`, `traceability`, `tasks`, `shipments`, `wave-settle`) lea tablas de un módulo del que no depende. B puede ser una etapa posterior con su propio ADR |
| C2-4 | Área de las tablas en `scripts/data-model.mjs` | Tabla de 2.4 | Aprobar la tabla de 2.4: verificación a Inventario, `contact` a Compras, catálogo a Inventario, tablas avanzadas sin cambio |
| C2-5 | Con el catálogo en Inventario, 12 sitios de Producción, Compras y Calidad bloquean `product` (orden global de ADR 0074) | A: permitir en T1 el candado (no la escritura) de una tabla de la dependencia (nueva permanente P-9). B: dejar las tablas del catálogo con dueño de núcleo aunque el código se mude. C: Inventario expone `lockProducts(tx, ids)` en su segunda entrada y los módulos la usan | **C.** El orden de candados queda en manos del dueño de la tabla, es verificable (P-l) y no agrega excepciones. Es un cambio mecánico con revisor |
| C2-6 | Columnas de criterio dentro de `quality_inspection` (P-7) con el documento de Inventario | A: Inventario escribe la fila completa con los valores que entrega el puerto de Calidad, sin leerlos ni decidir con ellos; P-a lo vigila por columna. B: Calidad actualiza sus columnas en la misma transacción (excepción permanente de escritura de Calidad sobre tabla de Inventario). C: tabla nueva para los criterios (cambio de esquema y copia de datos) | **A.** Sin esquema, sin excepción de escritura y con una prueba que lo hace verificable |
| C2-7 | Qué permisos nombra el documento de verificación en Inventario | A: los entregan los puertos (Calidad: `quality.inspection.*`, `quality.lot.release`; Producción: `production.output.verify`) y T1 prohíbe a un módulo nombrar permisos de otro. B: Inventario los nombra directamente | **A.** Con B, Inventario quedaría atado a Calidad y Producción por texto |
| C2-8 | Qué es el «motor de Analítica» | A: Analítica solo presenta, compara y exporta; cada módulo calcula y aporta por el registro; `indicator-rules.ts` (puro) se queda en Inventario o baja a `src/lib`. B: mover `indicators.ts` a Analítica leyendo tablas de Inventario. C: no mover nada de Analítica en C2 | **A, con `indicator-rules.ts` en `src/lib`.** B contradice la decisión 3 del fundador (Analítica no consulta tablas); con C, `src/modules/analytics` sigue vacío |
| C2-9 | Cómo se parte `platform/locations` | A: en C2, solo las escrituras (lista de C2-J) y después de MOD-B2. B: en C2 aunque E-01 y E-02 pasen a ser lecturas de Almacén avanzado sobre tablas de Compras, Producción y Calidad. C: como dice `clasificacion-de-archivos.md` (incluidos `levels.ts` y `limits.ts`) | **A, fuera de C2 si MOD-B2 no está hecha.** C rompe `bootstrap.ts` y `placement.ts` (1.4); B solo cambia de lugar las excepciones |
| C2-10 | Regenerar `baseline/exports.txt` y `guarded-services.txt` en cada commit que mueve nombres entre módulos | A: autorizar la regeneración en esos commits, junto con P-c (la unión de nombres no pierde ninguno). B: no mover nombres entre módulos (sin C2-E, C2-F, C2-G) | **A.** Es exactamente el caso «baja intencional y aprobada»; P-c impide que se pierda algo sin querer |
| C2-11 | Pantallas de Almacén avanzado que hoy se muestran por ajuste o permiso de Inventario (tarimas, olas, empaque, sin acomodar, reposición) y el hallazgo de traslados del ADR 0110 (14, punto 11) | A: en C2 solo cambia el dueño en `routes.ts` donde la pantalla ya comprueba W; las demás siguen como Inventario. B: agregar la comprobación de módulo y arreglar traslados sin derecho en C2. C: arreglarlo en una etapa propia después de C2 | **A + C.** B cambia comportamiento (congelar) y no es «lugar y dueño» |
| C2-12 | `platform/contacts` sigue teniendo faceta «cliente» sin consumidor | A: a Compras completo. B: dejarlo en el núcleo hasta que haya otro consumidor | **A**, como propone la clasificación; si un módulo futuro necesita clientes, se decide entonces |
| C2-13 | Lecturas de Inventario sobre tablas de Producción (E-40) y el candado de `production_order` (E-32) | A: E-32 se queda como P-3; E-40 se resuelve con puertos (lo que lee `production-batch.ts` por `ProducedOrigin`; `issue.ts` y `outbound-waits.ts` por `MakeToOrder` y un puerto de surtido a producción). B: E-40 se vuelve permanente junto a P-2 | **A**, con E-32 permanente y los documentos corregidos para que digan lo mismo |
| C2-14 | Hallazgos de MOD-C1 anotados para después (área de sistema creada antes de validar; «Otro» toma producido que espera etapas sin Producción) | A: fuera de C2, etapa propia. B: dentro de C2 | **A.** Son cambios de comportamiento |

## 9. Lo que no se verificó

- No se ejecutó ninguna prueba ni se midió el costo en CI de las nuevas.
- Las cifras de importaciones y exportaciones salen de búsquedas sobre el
  código (incluidos los 97 nombres del motor); no cuentan accesos por
  relación de Prisma ni SQL directo fuera de lo que ya detecta
  `source-scan.ts`.
- No se comprobó que `eslint-plugin-boundaries` acepte dos archivos de
  entrada por elemento con la versión instalada; si no, la alternativa es
  una entrada `engine.ts` declarada como elemento propio.
- No se revisaron pantallas en navegador.
- El diseño de los puertos nuevos es una propuesta: cada uno necesita su
  sección en un ADR antes de programarse.
