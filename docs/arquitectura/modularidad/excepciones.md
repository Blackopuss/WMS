# Excepciones arquitectónicas actuales

MOD-A · 2026-12-05 · ADR 0109. Todo lo que hoy rompe una regla de la
arquitectura objetivo, con su evidencia y la etapa en que desaparece.

Desde MOD-D1 esta lista es la lista de permitidos de la prueba de
arquitectura (`tests/modularity/exceptions.ts`, cada entrada con su número):
la prueba falla con cualquier caso que no esté ahí y también si una entrada
ya no corresponde a nada, así que la lista solo puede bajar. Las de la
sección 6 son permanentes y están justificadas.

Qué vigila la prueba y qué no:

- **Vigila** las secciones 1, 2, 3 y 4 (accesos a tablas, archivos del
  núcleo que nombran permisos de módulos, ciclo del núcleo e importaciones
  entre módulos) y E-57.
- **No ve todavía** E-05, la parte de E-02 sobre `product` y
  `product_category`, y la de E-04 sobre `facility`: hoy esas tablas son
  del núcleo (`platform/catalog`, `platform/locations`). Se vuelven
  excepciones visibles cuando el catálogo pase a Inventario (MOD-C2).
- **No ve** las lecturas por relación (un `where` o `include` que cruza a
  la tabla de otro módulo sin nombrar su modelo). Solo detecta llamadas
  directas al modelo y `lockRows`.
- **Desde MOD-B vigila además** que un módulo solo toque tablas de otro
  cuando los dos declaran una relación (`dependsOn` o `integratesWith`).
  Los dos acoplamientos sin relación declarada que quedan son E-41 y E-42
  (`COUPLINGS_WITHOUT_DECLARED_RELATION`). Declarar una integración **no**
  quita una lectura de la lista de excepciones: una integración se usa por
  interfaz pública o por registro, no leyendo tablas.
- **«B2»** en la columna de etapa: lo que `etapas.md` ponía en MOD-B y el
  fundador dejó fuera al autorizarla (2026-12-05: MOD-B es solo
  dependencias y estado efectivo, sin refactorizaciones generales). Queda
  para la subetapa MOD-B2, sin abrir.
- E-44 (Calidad lee reportes de producción) estaba cubierta por
  `dependsOn: production`. El fundador decidió el 2026-12-05 (D-2) que no
  entrara a la lista: MOD-C1 la resolvió con el puerto del origen producido
  (ADR 0110, sección 4).

Cómo se midió: un script contó importaciones entre áreas y otro buscó
llamadas de Prisma y `lockRows` por modelo, comparadas con el área de cada
tabla en `scripts/data-model.mjs`. Commit `d797696`.

## 1. El núcleo lee tablas de módulos

Regla: el núcleo no lee, bloquea ni escribe tablas de un módulo.

| # | Archivo del núcleo | Tablas | Para qué | Solución | Etapa |
| --- | --- | --- | --- | --- | --- |
| E-01 | `platform/locations/facilities.ts` | `stock_balance`, `stock_reservation`, `warehouse_task`, `pick_wave`, `outbound_order`, `shipment`, `container`, `stock_count`, `facility_transfer`, `incident`, `equipment`, `purchase_order`, `purchase_request`, `production_order`, `production_request`, `quality_inspection` | Qué impide archivar un almacén (`refuseWhatStaysOpen`) y la etiqueta «Tiene existencias» | Cada módulo aporta lo que sigue abierto en un almacén | B2 |
| E-02 | `platform/locations/hierarchy.ts` | `stock_balance`, `container`, `stock_count`, `production_order`, `production_request`, `product`, `product_category` | Qué impide archivar, mover o cambiar el uso de una ubicación; restricciones | Aportación; el archivo pasa a Almacén avanzado | B (declarada) y C2 |
| E-03 | `platform/catalog/products.ts` | `stock_balance`, `stock_movement_line`, `stock_reservation`, `warehouse_task`, `stock_count_line`, `exit_import_row`, `purchase_order_line`, `purchase_receipt_line` | Qué impide archivar un producto o cambiar su control | El catálogo pasa a Inventario; lo de Compras, por aportación | B (declarada) y C2 |
| E-04 | `platform/billing/company-insights.ts` | `outbound_order`, `stock_movement`, `production_order`, `purchase_order`, `facility` | Cifras de uso en la consola | Aportación de cada módulo | B2 |
| E-05 | `platform/automations/rules.ts` | `product_category` | Opciones de una condición | Aportación del catálogo | B2 |
| E-06 | `modules/registry/demo.ts` | `warehouse_task` | Carga de la demostración | Leer por el servicio de Inventario | B2 |

## 2. El núcleo nombra módulos

Regla: agregar un módulo no toca el núcleo.

| # | Dónde | Qué nombra | Solución | Etapa |
| --- | --- | --- | --- | --- |
| E-10 | `platform/authorization/catalog.ts` | 122 permisos de módulos (de 154), sus roles y `ROLE_MODULE` | Cada módulo declara sus permisos y roles | B2 |
| E-11 | `platform/authorization/policy.ts` | Permisos de módulos en las excepciones de terminal | El permiso declara si se conserva en terminal | B2 |
| E-12 | `platform/files/purposes.ts` | 16 permisos de los cuatro módulos | Cada módulo declara sus propósitos | B2 |
| E-13 | `platform/api/capabilities.ts`, `platform/api/http.ts` | 10 permisos de Inventario y Compras; `http.ts` pregunta por `inventory.cost.read` | Cada módulo declara sus capacidades | B2 |
| E-14 | `platform/contacts/suppliers.ts` | `purchasing.supplier.*` | Pasa a Compras | C2 |
| E-15 | `platform/catalog/*` | `inventory.product.*`, `inventory.presentation.*` | Pasa a Inventario | C2 |
| E-16 | `platform/locations/*` (`facilities.ts`, `hierarchy.ts`, `locations.ts`, `custom-values.ts`) | `inventory.location.*`, `inventory.facility.reactivate` | La parte de jerarquía pasa a Almacén avanzado | C2 |
| E-17 | `platform/custom-fields` | Un permiso de lectura por entidad (`inventory.product.read`, `inventory.location.read`, `purchasing.supplier.read`) | Cada entidad la declara su módulo | B2 |
| E-18 | `components/app-shell/nav.ts` | Ids de módulo fijos y su lista repetida | Cada módulo aporta sus secciones | B2 |
| E-19 | `evidence_photo` | Una columna por dueño de foto | Se queda: cambiarlo es un cambio de esquema sin beneficio (sección 6) | — |

## 3. Ciclos dentro del núcleo

Regla: las áreas del núcleo no se importan en círculo.

| # | Ciclo | Causa | Solución | Etapa |
| --- | --- | --- | --- | --- |
| E-20 | `billing` ↔ `locations`, `billing` ↔ `settings`, y `catalog`, `custom-fields` → `billing` | El guard de módulos vive en `billing` | Contrato, registro y guard salen a un área propia | B2 |
| E-21 | `auth` ↔ `notifications`, `authorization` ↔ `notifications` | `notify` necesita permisos y los cambios de equipo y de sesión avisan | Se documenta; hoy ninguna usa a la otra al cargar. Se revisa en B si se puede cortar con un puerto | B2 |
| E-22 | `auth` ↔ `terminals` | La sesión de PIN es una sesión de Better Auth | Se queda (sección 6) | — |
| E-23 | Componente de diez áreas: `auth`, `authorization`, `billing`, `custom-fields`, `locations`, `notifications`, `settings`, `staff`, `tenancy`, `terminals` | La suma de E-20 a E-22 más `tenancy` → `locations` (`ensureDefaultLocation`) | Baja a cuatro o cinco áreas al resolver E-20 | B2 |

## 4. Módulos que tocan tablas de otro módulo

Regla: un módulo lee tablas de otro solo si lo declaró (`dependsOn` o
`integratesWith`) y nunca las escribe.

### 4.1 Escrituras y candados

| # | Quién | Tabla | Dónde | Solución | Etapa |
| --- | --- | --- | --- | --- | --- |
| E-30 | Producción | `warehouse_task` (escribe y bloquea), `stock_reservation` (escribe) | `production/orders.ts`, al cancelar una orden. Cancela las tareas `ISSUE` sin la bitácora ni el aviso por tarea que sí da `cancelLockedTasks` | Usar `cancelLockedTasks` y `releaseReservations` | B, con revisor |
| E-31 | Inventario | `production_request` (escribe) | `outbound-waits.ts` (`cancelAskedFor`) | Excepción ya aceptada en ADR 0094; pasa al puerto `MakeToOrder` | C2 |
| E-32 | Inventario | `production_order` (bloquea) | `issue.ts`, `tasks.ts`: cada paso de una tarea `ISSUE` bloquea su orden | Se queda (sección 6) | — |
| E-33 | Calidad | `customer_return` (bloquea) | `inspections.ts` | Desaparece al pasar la verificación básica a Inventario | C2 |
| E-34 | Producción | `warehouse_task` (bloquea) | `production/close.ts`, antes de cancelar con `cancelLockedTasks`. Encontrada por la prueba de MOD-D1 | Que el candado lo tome Inventario dentro de su servicio | B, con revisor |

### 4.2 Lecturas sin declarar

| # | Quién | Tablas | Dónde | Solución | Etapa |
| --- | --- | --- | --- | --- | --- |
| E-40 | Inventario | `production_order_line`, `production_report_line`, `production_request` | `issue.ts`, `tasks.ts`, `production-batch.ts`, `outbound-waits.ts` | `integratesWith: production` ya está declarado (MOD-B); falta mover el código a integraciones | B (declarada) y C2 |
| E-41 | Inventario | `purchase_receipt`, `purchase_order` | `labels.ts`, `traceability.ts` | Compras aporta sus etiquetas y su rastro | C2 |
| E-42 | Inventario | `quality_inspection` | `customer-returns.ts`, `production-batch.ts` | Deja de ser cruce: la verificación pasa a Inventario | C2 |
| E-43 | Producción | `quality_inspection`, `quality_inspection_result` | `close.ts`, `recipes.ts`, `reports.ts` | Leer por la interfaz de Inventario | C2 |
| E-44 | ~~Calidad lee `production_report`, `production_report_line`~~ **Resuelta en MOD-C1** | `inspections.ts` e `indicators.ts` ya no importan Producción ni leen sus tablas: usan el puerto `ProducedOrigin` (interfaz en `inventory/produced-origin.ts`, implementación en `production/produced-origin.ts`, entregada por el registro). Lo fija `architecture.int.test.ts` («Calidad reaches Producción only through its port») y el registro de consultas de `tests/quality/produced-origin.int.test.ts` | Puerto (ADR 0110, sección 4) | C1 (hecho) |
| E-45 | Calidad | `purchase_receipt_line` | `inspections.ts` | Compras aporta el origen «recibido» | C2 |
| E-46 | Compras, Producción, Calidad | Saldos, movimientos, lotes, series, mínimos, reservas, retenciones | Varios | Declaradas por `dependsOn: inventory`; a mediano plazo se leen por la interfaz de Inventario | — |

## 5. Otras

| # | Qué | Evidencia | Solución | Etapa |
| --- | --- | --- | --- | --- |
| E-50 | ~~El estado de un módulo no mira sus dependencias~~ **Resuelta en MOD-B (2026-12-05)** | `entitlements.ts` calcula ahora el estado efectivo con el grafo que declara el registro (`module-relations.ts`); un proceso sin grafo declarado no evalúa derechos | Estado efectivo | B (hecho) |
| E-51 | El dueño de un permiso se decide dos veces | `guard.ts` por prefijo y `registry.ts` por contrato. Desde MOD-B, `platform/api/capabilities.ts` (`capabilityIsContracted`) usa la misma regla de prefijo para saber de qué módulo es una capacidad | Una sola función | B2 |
| E-52 | ~~Calidad `dependsOn: production`~~ **Resuelta en MOD-C1** | `quality/contract.ts` declara `dependsOn: ["inventory"]` e `integratesWith: ["production", "purchasing", "warehouse"]`; `contracts.int.test.ts` y `lifecycle.int.test.ts` lo fijan | `dependsOn: inventory` e integración | C1 (hecho) |
| E-53 | Código de un módulo sirve a empresas que no lo contrataron | `quality/inspections.ts` atiende a Producción sin Calidad con `production.output.verify` | Verificación básica en Inventario | C2 |
| E-54 | ~~Producción exige una ubicación de jerarquía~~ **Resuelta en MOD-C1** | `ensureProductionArea` (`platform/locations/production-area.ts`) crea, en su propia transacción, el área «Producción» cuando el almacén no tiene ninguna; la usan crear una orden, el reproceso, la solicitud y «Dónde se produce». Probado en las combinaciones sin Almacén avanzado | Área de producción de sistema | C1 (hecho) |
| E-55 | Una ubicación de sistema depende de niveles | «Preparación» nace con `levelId`; toda empresa nace con tres niveles. El área de producción de sistema de MOD-C1 también usa el nivel más amplio (D-8: así no cambia el esquema ni el `CHECK`) | Las de sistema nuevas, sin nivel | Sigue abierta; ya no es de C1 (D-8) |
| E-56 | La interfaz de Inventario mezcla pantallas y motor | `inventory/index.ts` exporta 698 nombres | Dos entradas y regla de ESLint | C2 |
| E-57 | La regla que prohíbe el cliente sin empresa cubre solo módulos y seis áreas del núcleo | `eslint.config.mjs`, bloque `tenantData`; faltan `approvals`, `processes`, `notifications`, `settings`, `entitlements`, que hoy no lo usan | Hecho en MOD-D1 sin tocar ESLint: la prueba fija las 14 áreas del núcleo que hoy usan el cliente sin empresa y falla si aparece otra | D1 |
| E-58 | Quitar un módulo tarda hasta 15 s en el otro proceso | `ENTITLEMENT_CACHE_MS`; la invalidación es por proceso. Los vencimientos por fecha no dependen de la caché: se evalúan en cada lectura. Comprobado con dos procesos reales en `tests/modularity/processes.int.test.ts` (MOD-B) | Se documenta; no se corrige | Permanente mientras no haya un canal entre procesos |
| E-59 | Pruebas de pantallas solo con todos los módulos | `verify:ui`, `verify:a11y` y la cuenta demo | Matriz de combinaciones | D1 y D2 |
| E-60 | Dos caminos para cancelar tareas de surtido a producción | `production/orders.ts` y `cancelLockedTasks` | Igual que E-30 | B2 |

## 6. Excepciones permanentes y justificadas

| # | Excepción | Por qué se queda | Cómo se vigila |
| --- | --- | --- | --- |
| P-1 | Ganchos de Almacén avanzado dentro de Inventario (`placement`, `putaway`, `unplaced`, `cross-docking`, `contained`, parte de `containers`, `wave-settle`) | Corren dentro de la transacción que escribe existencias, con su orden de candados. Sacarlos rompe ADR 0074 y la regla de no tocar el núcleo de movimientos | Dormidos sin el módulo: su ajuste se lee apagado. Prueba por combinación |
| P-2 | Integraciones dentro de Inventario (`production-entry`, `production-batch`, `issue`, `receipt-entry`, `return-exit`) | El saldo solo cambia en Inventario | Carpeta de integraciones y `integratesWith` declarado |
| P-3 | Inventario bloquea `production_order` en las tareas `ISSUE` (E-32) | Es parte del orden global de candados | `tests/server/lock-order.int.test.ts` |
| P-4 | Disparadores de base que repiten reglas de un módulo | Son la última defensa de la integridad | Sin cambio |
| P-5 | Una columna por dueño en `evidence_photo` (E-19) | Llave foránea compuesta por empresa; hacerla genérica quitaría esa garantía | Sin cambio |
| P-6 | `auth` ↔ `terminals` (E-22) | La sesión de PIN es una sesión de la misma persona | Sin cambio |
| P-7 | Columnas de criterio dentro de `quality_inspection` | No se cambia el esquema; la frontera se cumple en el código | Prueba de arquitectura (`responsabilidades.md`, 3.7) |
| P-8 | Un solo esquema con todas las tablas | Es lo que permite que un módulo apagado nunca rompa una consulta | — |
