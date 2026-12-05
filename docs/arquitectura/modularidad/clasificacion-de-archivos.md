# Clasificación de archivos del núcleo y de los módulos

MOD-A · 2026-12-05 · ADR 0109. Dice a qué nivel pertenece cada parte del
código en la arquitectura objetivo y qué pasa con ella. No se movió nada:
las rutas son las de hoy (commit `d797696`). Las líneas excluyen pruebas.

Acciones posibles: **se queda**, **se parte** (parte del archivo cambia de
dueño), **se mueve** (el archivo entero cambia de carpeta) y **aporta** (deja
de leer o nombrar a otro y recibe una aportación por registro).

## 1. Núcleo (`src/platform`, 26 áreas, ~54,500 líneas)

| Área | Líneas | Nivel objetivo | Acción | Etapa |
| --- | --- | --- | --- | --- |
| `auth` | 4,564 | Núcleo › Identidad | Se queda | — |
| `tenancy` | 535 | Núcleo › Identidad | Se queda | — |
| `authorization` | 5,204 | Núcleo › Identidad | Se parte: el catálogo de permisos y roles lo declara cada módulo | B |
| `terminals` | 1,143 | Núcleo › Identidad | Se queda | — |
| `entitlements` | 635 | Núcleo › Comercial | Se queda; gana el estado efectivo | B |
| `billing` | 4,082 | Núcleo › Comercial y Consola | Se parte (sección 2.1) | B |
| `audit` | 958 | Núcleo › Servicios | Se queda | — |
| `settings` | 235 | Núcleo › Servicios | Se queda; una definición puede exigir un módulo distinto al de su prefijo | B |
| `files` | 5,141 | Núcleo › Servicios | Aporta: los propósitos de archivo los declara cada módulo | B |
| `email` | 1,208 | Núcleo › Servicios | Se queda | — |
| `jobs` | 611 | Núcleo › Servicios | Se queda | — |
| `notifications` | 1,634 | Núcleo › Servicios | Se queda | — |
| `legal` | 151 | Núcleo › Servicios | Se queda | — |
| `ops` | 1,591 | Núcleo › Servicios | Se queda | — |
| `approvals` | 1,421 | Núcleo › Motores | Se queda | — |
| `processes` | 3,601 | Núcleo › Motores | Se queda | — |
| `custom-fields` | 1,660 | Núcleo › Motores | Se queda | — |
| `search` | 650 | Núcleo › Motores | Se queda; `normalizeSearch` baja a `src/lib` | C2 |
| `automations` | 2,983 | Núcleo › Motores | Aporta: deja de leer `product_category` | B |
| `api` | 2,804 | Núcleo › Motores | Aporta: las capacidades de la API las declara cada módulo | B |
| `locations` | 3,709 | Núcleo › Lugar mínimo y Almacén avanzado | Se parte (sección 2.2) | B y C2 |
| `catalog` | 2,910 | Inventario | Se mueve (sección 2.3) | C2 |
| `contacts` | 587 | Compras | Se mueve (sección 2.4) | C2 |
| `staff` | 442 | Consola interna | Se queda; se reclasifica | — |
| `support` | 4,648 | Consola interna | Se queda; se reclasifica | — |
| `knowledge` | 1,404 | Consola interna | Se queda; se reclasifica | — |

## 2. Áreas del núcleo que se parten o se mueven

### 2.1 `platform/billing`

| Archivo | Líneas | Destino | Motivo |
| --- | --- | --- | --- |
| `contract.ts` | 151 | Núcleo › módulos | Contrato de módulo: no es cobro |
| `registry.ts` | 173 | Núcleo › módulos | Registro y validación de dependencias |
| `guard.ts` | 168 | Núcleo › módulos | Guard de servicio y pantalla. Lo importan `catalog`, `locations`, `custom-fields` y `settings`: es la causa del ciclo |
| `modules.ts` | 228 | Núcleo › módulos | Activar y quitar módulos |
| `provisioning.ts` | 450 | Comercial | Asignar plan |
| `payments.ts`, `validity.ts`, `prices.ts`, `contact.ts` | 731 | Comercial | Pagos manuales, vigencia, lista de precios |
| `companies.ts`, `overview.ts`, `console-search.ts` | 715 | Consola interna | Listas y búsqueda de la consola |
| `company-insights.ts` | 405 | Consola interna | Aporta: hoy lee pedidos, movimientos, órdenes de producción y de compra |
| `demo.ts` | 560 | Consola interna | Empresa de demostración |
| `load-test.ts` | 377 | Consola interna | Cuentas de la prueba de estrés |

### 2.2 `platform/locations`

| Archivo | Líneas | Destino | Motivo |
| --- | --- | --- | --- |
| `bootstrap.ts` | 103 | Núcleo › Lugar mínimo | «General» de toda empresa |
| `locations.ts` | 37 | Núcleo › Lugar mínimo | Leer la ubicación por omisión |
| `scope.ts` | 230 | Núcleo › Lugar mínimo | Alcance por almacén y zona |
| `facility-lock.ts` | 105 | Núcleo › Lugar mínimo | Puerta única de candados de almacén (ADR 0074) |
| `staging.ts`, `transit.ts` | 148 | Núcleo › Lugar mínimo | Ubicaciones de sistema. Se suma el área de producción de sistema |
| `facilities.ts` | 840 | Se parte | El almacén principal y el almacén activo son del núcleo. Crear, archivar y reactivar almacenes es de Almacén avanzado. `refuseWhatStaysOpen` aporta: hoy, junto con `hierarchy.ts`, lee 16 tablas de módulos |
| `hierarchy.ts` | 1,760 | Almacén avanzado | Crear, mover, editar y archivar ubicaciones. Hoy lee `product`, `stock_balance`, `container`, `stock_count`, `production_order`, `production_request` |
| `levels.ts` | 182 | Almacén avanzado | Niveles por almacén |
| `limits.ts` | 160 | Almacén avanzado | Capacidad y restricciones |
| `custom-values.ts` | 39 | Almacén avanzado | Campos personalizados de ubicación |

### 2.3 `platform/catalog` → Inventario

| Archivo | Líneas | Nota |
| --- | --- | --- |
| `products.ts` | 1,431 | Hoy lee saldos, reservas, tareas, conteos y líneas de compra para decidir si un producto se archiva o cambia de control. Lo de Inventario deja de ser cruce al mudarse; lo de Compras pasa a ser aportación |
| `presentations.ts`, `conversion-service.ts`, `conversion.ts` | 699 | Presentaciones y conversión |
| `units.ts`, `quantity.ts`, `measures.ts` | 405 | Unidades y cantidades |
| `imported-products.ts` | 279 | Altas desde una importación |

Ya exige permisos `inventory.product.*` e `inventory.presentation.*`: en la
práctica es de Inventario. Lo importan 42 archivos de la app y 27 de
Inventario; el cambio es mecánico.

### 2.4 `platform/contacts` → Compras

| Archivo | Líneas | Nota |
| --- | --- | --- |
| `suppliers.ts` | 540 | Exige `purchasing.supplier.*`: es de Compras |
| `facets.ts` | 24 | Facetas proveedor y cliente. La tabla `contact` no cambia |

### 2.5 Listas del núcleo que nombran módulos

| Archivo | Qué nombra | Objetivo |
| --- | --- | --- |
| `authorization/catalog.ts` (960) | 122 permisos de módulos, sus roles y `ROLE_MODULE` | Cada módulo declara sus permisos y roles; el registro los ensambla y `catalog.test.ts` los sigue comparando con la matriz aprobada |
| `authorization/policy.ts` | Excepciones de terminal con permisos de módulos (`TERMINAL_EXPORT_KEEP`, `TERMINAL_DESK_ONLY`) | Cada permiso declara si se conserva en una terminal |
| `files/purposes.ts` (273) | Permisos de los cuatro módulos por propósito | Cada módulo declara sus propósitos |
| `api/capabilities.ts` (94) | Permisos de Inventario y Compras | Cada módulo declara sus capacidades |
| `components/app-shell/nav.ts` | Ids de módulo fijos por sección | Cada módulo aporta sus secciones |
| `tenancy`, `billing` → `ensureDefaultLocation` | Crear «General» al crear una empresa | Se queda: es lugar mínimo del núcleo |

## 3. Inventario (`src/modules/inventory`, 111 archivos, 61,665 líneas)

Clases:

- **Base:** se queda en Inventario.
- **Almacén avanzado · gancho:** corre dentro de una transacción que escribe
  existencias. Se queda en Inventario, dormido sin el módulo. No se mueve.
- **Almacén avanzado · hoja:** nadie del núcleo de existencias lo importa.
  Se mueve a `src/modules/warehouse` en C2.
- **Analítica · aportación:** el cálculo se queda junto a sus datos y se
  expone como indicador aportado.
- **Analítica · motor:** se mueve a `src/modules/analytics` en C2.
- **Integración:** existe por otro módulo. Se queda en Inventario porque
  escribe existencias; pasa a una carpeta de integraciones en C2.
- **Mixto:** se parte.

| Clase | Archivos | Líneas |
| --- | --- | --- |
| Base | 67 | 32,315 |
| Almacén avanzado · gancho | 12 | 2,749 |
| Almacén avanzado · hoja | 10 | 9,055 |
| Analítica · aportación | 2 | 359 |
| Analítica · motor | 2 | 547 |
| Integración con Producción | 5 | 2,580 |
| Integración con Compras | 2 | 1,017 |
| Mixto | 10 | 11,998 |
| `index.ts` | 1 | 1,045 |

| Archivo | Líneas | Clase | Nota |
| --- | --- | --- | --- |
| `abc-rules.ts` | 61 | Almacén avanzado · gancho | Clasificación ABC; la usan conteos cíclicos y reubicaciones |
| `approval-keys.ts` | 26 | Base |  |
| `approval-requester.ts` | 46 | Base |  |
| `approval-rules.ts` | 19 | Base |  |
| `approvals.ts` | 59 | Base | Tipos de aprobación de ajustes, conteos y desechos |
| `automation-block.ts` | 360 | Base | Acción «Bloquear» de automatizaciones |
| `automations.ts` | 704 | Base | Disparadores y acciones de Inventario |
| `average-cost.ts` | 174 | Base |  |
| `calendar-day.ts` | 94 | Base | Día del calendario de la empresa |
| `contained.ts` | 66 | Almacén avanzado · gancho | Lo que está en una tarima no se toma suelto; lo consultan movimientos y reservas |
| `container-rules.ts` | 137 | Almacén avanzado · gancho |  |
| `containers.ts` | 2040 | Mixto | Armar, sacar y mover tarimas es de Almacén avanzado; lo llaman recepción, tareas y empaque dentro de su transacción |
| `contract.ts` | 21 | Base |  |
| `count-accuracy.ts` | 237 | Analítica · aportación | Exactitud de conteos |
| `counts.ts` | 1852 | Base | Conteos manuales. Llama a `cycle-counts` para lo programado |
| `cross-dock-rules.ts` | 111 | Almacén avanzado · gancho |  |
| `cross-docking.ts` | 466 | Almacén avanzado · gancho | Reparto a pedidos que esperan; corre dentro de la entrada y de la recepción |
| `customer-return-states.ts` | 73 | Base |  |
| `customer-returns.ts` | 2004 | Base |  |
| `cycle-counts.ts` | 1152 | Mixto | Programas y ronda son de Almacén avanzado; `counts` usa el umbral de revisión |
| `daily-digest.ts` | 417 | Base | Resumen diario por correo |
| `day-summary.ts` | 188 | Base | Resumen del día en Inicio: operativo, se queda (fundador, 2026-12-05) |
| `disposal.ts` | 1061 | Base |  |
| `entry-repeat.ts` | 16 | Base |  |
| `equipment.ts` | 1837 | Base | Equipos del almacén: se quedan en la base (fundador, 2026-12-05) |
| `equipment-rules.ts` | 108 | Base |  |
| `exit-import.ts` | 1382 | Base |  |
| `exit-import-apply.ts` | 541 | Base |  |
| `exports.ts` | 596 | Mixto | Exportaciones de la base; el tipo `indicadores` pasa a Analítica |
| `facility-transfer-pdf.ts` | 369 | Almacén avanzado · hoja |  |
| `facility-transfer-states.ts` | 82 | Almacén avanzado · hoja |  |
| `facility-transfers.ts` | 2792 | Almacén avanzado · hoja | Traslados entre almacenes: solo existen con varios almacenes |
| `first-steps.ts` | 197 | Base | Guía inicial |
| `holds.ts` | 377 | Base | Retenciones |
| `import-apply.ts` | 505 | Base |  |
| `import-classification.ts` | 408 | Base |  |
| `import-confirmation.ts` | 252 | Base |  |
| `import-release.ts` | 310 | Base |  |
| `import-stock.ts` | 346 | Base |  |
| `import-template.ts` | 307 | Base |  |
| `import-validation.ts` | 837 | Base |  |
| `imports.ts` | 589 | Base |  |
| `incident-states.ts` | 85 | Base |  |
| `incidents.ts` | 1148 | Base |  |
| `indicator-export.ts` | 267 | Analítica · motor | Archivo de indicadores |
| `indicator-headline.ts` | 122 | Analítica · aportación | Cifras principales de Inventario |
| `indicator-rules.ts` | 280 | Analítica · motor | Periodos, medianas y percentiles |
| `indicators.ts` | 1237 | Mixto | Aportación de Inventario; zonas y tiempo de acomodo los aporta Almacén avanzado |
| `inspection.ts` | 237 | Base | Listas «Por inspeccionar» y «En restauración» |
| `inventory-value.ts` | 114 | Base | Valor del inventario |
| `issue.ts` | 250 | Integración con Producción | Tareas «Surtir a producción» |
| `labels.ts` | 755 | Mixto | Etiquetas de la base; las de ubicación y tarima siguen a Almacén avanzado |
| `location-occupancy.ts` | 210 | Almacén avanzado · hoja | Ocupación por ubicación |
| `lot-resolve.ts` | 233 | Base |  |
| `lot-rules.ts` | 130 | Base |  |
| `lots.ts` | 737 | Base |  |
| `minimums.ts` | 363 | Base |  |
| `movements.ts` | 3787 | Base | Núcleo de existencias. No se toca |
| `notices.ts` | 155 | Base |  |
| `outbound-import.ts` | 1317 | Base |  |
| `outbound-orders.ts` | 1847 | Base |  |
| `outbound-states.ts` | 103 | Base |  |
| `outbound-waits.ts` | 883 | Integración con Producción | Esperas de pedidos ligadas a solicitudes de producción; única escritura sobre `production_request` |
| `packing.ts` | 1556 | Almacén avanzado · hoja | Verificación y empaque (fundador, 2026-12-05) |
| `pick-route.ts` | 62 | Base | Orden de recorrido; también ordena «Mis tareas» |
| `picking.ts` | 409 | Base | Surtido simple: de dónde se surte |
| `placement.ts` | 581 | Almacén avanzado · gancho | Capacidad y restricciones; se llama en toda operación que mete existencias. Sin filas de capacidad no hace nada |
| `product-stock.ts` | 342 | Base |  |
| `production-batch.ts` | 103 | Integración con Producción | Documento de proceso «Lote producido» |
| `production-entry.ts` | 1306 | Integración con Producción | Movimiento `PRODUCTION` y su reversa |
| `putaway.ts` | 724 | Almacén avanzado · gancho | Tareas de acomodo; nacen dentro de la transacción que mete existencias |
| `putaway-rules.ts` | 59 | Almacén avanzado · gancho |  |
| `quick-exit.ts` | 664 | Base |  |
| `receipt-entry.ts` | 636 | Integración con Compras | Entrada de una recepción de compra |
| `reconciliation.ts` | 616 | Base |  |
| `repair-release.ts` | 75 | Base |  |
| `replenishment.ts` | 1188 | Almacén avanzado · hoja | Reglas, «Reponer ahora» y ronda |
| `replenishment-rules.ts` | 146 | Almacén avanzado · hoja |  |
| `reservation-sources.ts` | 17 | Base |  |
| `reservations.ts` | 327 | Base |  |
| `return-exit.ts` | 381 | Integración con Compras | Salida de una devolución al proveedor |
| `return-holds.ts` | 110 | Base |  |
| `scanned-place.ts` | 74 | Base |  |
| `search.ts` | 451 | Mixto | Fuentes de búsqueda; las de documentos avanzados siguen a su módulo |
| `serial-rules.ts` | 117 | Base |  |
| `serials.ts` | 363 | Base |  |
| `settings.ts` | 936 | Mixto | Ajustes; cada definición declara su módulo dueño. Las claves no cambian |
| `setup-rules.ts` | 164 | Mixto | El paso «Tus ubicaciones» lo aporta Almacén avanzado |
| `shipment-pdf.ts` | 336 | Base |  |
| `shipment-process.ts` | 39 | Base |  |
| `shipment-ready.ts` | 59 | Base | Lee el modo de empaque para saber qué pedido está listo |
| `shipment-states.ts` | 58 | Base |  |
| `shipments.ts` | 1987 | Base |  |
| `slotting.ts` | 1345 | Almacén avanzado · hoja | Sugerencias de reubicación |
| `slotting-rules.ts` | 123 | Almacén avanzado · hoja |  |
| `status-change.ts` | 794 | Base |  |
| `status-filter.ts` | 65 | Base |  |
| `stock-sources.ts` | 59 | Base |  |
| `stock-status.ts` | 62 | Base |  |
| `task-states.ts` | 112 | Base |  |
| `tasks.ts` | 3605 | Mixto | Motor de tareas de la base; contiene pasos de tarima, ola y acomodo como ganchos |
| `traceability.ts` | 1062 | Mixto | Rastreo de la base; enlaza documentos de otros módulos por lectura |
| `unplaced.ts` | 392 | Almacén avanzado · gancho | «Sin acomodar» y lugares de paso |
| `valuation.ts` | 165 | Base |  |
| `wait-states.ts` | 38 | Integración con Producción |  |
| `wave-settle.ts` | 50 | Almacén avanzado · gancho | Cierra la ola cuando sus pedidos terminan; lo llaman pedidos y tareas |
| `wave-states.ts` | 58 | Almacén avanzado · gancho |  |
| `waves.ts` | 1244 | Almacén avanzado · hoja | Surtido por olas |
| `webhooks.ts` | 37 | Base |  |
| `zones.ts` | 44 | Almacén avanzado · gancho | Zona de una ubicación; la usan olas e indicadores |

`index.ts` exporta 698 nombres y mezcla lo que usan las pantallas con el
motor interno que usan otros módulos dentro de su transacción. En C2 se
parte en dos entradas, con una regla de ESLint que impide a `src/app` usar
la segunda.

## 4. Producción, Compras y Calidad

Se quedan en su módulo. Solo cambia lo siguiente:

| Archivo | Líneas | Cambio | Etapa |
| --- | --- | --- | --- |
| `production/orders.ts` | — | Cancelar una orden deja de escribir `warehouse_task` y `stock_reservation`: usa `cancelLockedTasks` y `releaseReservations` de Inventario | B |
| `production/orders.ts`, `recipe-area.ts`, `requests.ts` | — | Aceptan el área de producción de sistema | C1 |
| `production/close.ts`, `recipes.ts`, `reports.ts` | — | Dejan de leer `quality_inspection*`: leen la verificación por la interfaz de Inventario | C2 |
| `production/indicators.ts` | — | Pasa a ser indicador aportado a Analítica | C2 |
| `production/report-process.ts` | — | La operación «Verificación» se aporta como origen de verificación | C2 |
| `purchasing/receipts.ts`, `returns.ts`, `suggestions.ts` | — | Siguen leyendo saldos, mínimos y reservas: Inventario es su dependencia obligatoria | — |
| `purchasing/reports.ts`, `supplier-comparison.ts` | — | Se quedan en Compras (fundador, 2026-12-05). Compras puede aportar además estadísticas históricas a Analítica | C2 |
| `purchasing/receipts.ts` | — | Aporta el origen de verificación «recibido» | C2 |
| `quality/contract.ts` | 21 | `dependsOn: ["inventory"]`, `integratesWith: ["production", "purchasing"]` | C1 |
| `quality/inspections.ts` | 3,117 | Se parte: el núcleo operativo pasa a Inventario; criterios, defectos, muestreo, evidencia y pérdidas se quedan (ver `responsabilidades.md`, sección 3) | C2 |
| `quality/inspection-rules.ts`, `inspection-states.ts` | 208 | Estados y reglas de cantidades pasan a Inventario; `judgeAnswer` y `sampleSize` se quedan | C2 |
| `quality/plans.ts`, `plan-rules.ts`, `defects.ts`, `settings.ts`, `approvals.ts` | — | Se quedan | — |
| `quality/indicators.ts` | — | Pasa a ser indicador aportado a Analítica | C2 |
| `quality/deactivation.ts` | — | Se queda; las verificaciones abiertas las cuenta Inventario | C2 |

## 5. Registro (`src/modules/registry`)

Se queda como el único lugar donde la app junta los módulos. Gana:

| Archivo nuevo o ampliado | Aportación |
| --- | --- |
| `index.ts` | Los seis contratos, con `integratesWith` y `conflictsWith` |
| Permisos y roles | Lo que hoy está fijo en `authorization/catalog.ts` |
| Propósitos de archivo y capacidades de la API | Lo que hoy está fijo en `files/purposes.ts` y `api/capabilities.ts` |
| Menú | Lo que hoy está fijo en `nav.ts` |
| Qué impide archivar | Lo que hoy leen `locations/facilities.ts`, `locations/hierarchy.ts` y `catalog/products.ts` |
| Cifras de la consola | Lo que hoy lee `billing/company-insights.ts` |
| Pasos de la guía inicial | El paso de ubicaciones |
| Orígenes y criterios de verificación | Ver `responsabilidades.md`, sección 3.3 |
| Indicadores | Lo que cada módulo aporta a Analítica |
| `demo.ts` | Deja de leer `warehouse_task` directo |

## 6. Pantallas y rutas (`src/app`)

Dueño de cada sección. El mapa ruta → módulo completo, pantalla por
pantalla, es un entregable de MOD-D1: lo usa la prueba que comprueba que
una empresa no ve enlaces a módulos que no tiene.

| Ruta | Dueño objetivo |
| --- | --- |
| `(auth)`, `confirmar-correo`, `terminal`, `sin-conexion` | Núcleo |
| `(sitio)` | Sitio público |
| `interno` | Consola interna |
| `inicio`, `avisos`, `buscar`, `aprobaciones`, `procesos` | Núcleo (cada bloque lo aporta su módulo) |
| `configuracion` (equipo, plan, operación, campos, procesos, automatizaciones, API, terminales, accesos, titularidad, soporte, bitácora, avisos, pin, aprobaciones) | Núcleo |
| `configuracion/inicial`, `configuracion/equipos-del-almacen` | Inventario |
| `configuracion/almacenes`, `ubicaciones` | Almacén avanzado (la base solo ve su almacén principal) |
| `configuracion/lotes-de-produccion` | Producción |
| `configuracion/defectos` | Calidad |
| `inventario` (lista, ficha, nuevo, importar, exportar, bajas, lotes, por caducar, por inspeccionar, en restauración, rastrear) | Inventario |
| `inventario/sin-acomodar`, `tarimas`, `reposicion`, `reubicaciones` | Almacén avanzado |
| `inventario/indicadores` | Analítica |
| `inventario/[id]/receta` | Producción |
| `inventario/[id]/inspeccion` | Calidad |
| `movimientos` (entrada, salida, salida rápida, ajuste, saldo inicial, reubicar) | Inventario |
| `movimientos/traslados` | Almacén avanzado |
| `pedidos` (lista, ficha, nuevo, importar, embarques, devoluciones) | Inventario |
| `pedidos/olas`, `pedidos/[id]/empaque` | Almacén avanzado |
| `conteos` (lista, ficha) | Inventario |
| `conteos/programas` | Almacén avanzado |
| `conteos/exactitud` | Analítica |
| `tareas` | Inventario; `tareas/olas` es de Almacén avanzado |
| `incidencias` | Inventario |
| `recepcion`, `compras` | Compras |
| `produccion` | Producción; `produccion/indicadores` es de Analítica |
| `calidad/verificar`, `calidad/verificaciones` | Inventario (verificación básica), con los criterios de Calidad |
| `calidad/indicadores` | Analítica |
| `api/v1` (`_routes/inventory.ts`, `purchasing.ts`) | Cada archivo, de su módulo |
| `api/exportaciones`, `api/etiquetas`, `api/importaciones`, `api/movimientos`, `api/pedidos` | Inventario (el tipo `indicadores`, de Analítica) |
| `api/compras` | Compras |
| `api/archivos`, `api/auth`, `api/salud`, `api/baja-de-avisos` | Núcleo |

## 7. Confirmado por el fundador (2026-12-05)

| Tema | Decisión |
| --- | --- |
| Empaque (`packing.ts`) | Almacén avanzado |
| Resumen del día (`day-summary.ts`) | Se queda en Inventario: es operativo. Analítica ofrece históricos, comparaciones y tendencias |
| «Compras por proveedor» | La gestión operativa se queda en Compras. Analítica ofrece estadísticas históricas y comparativas |

Por resolver al implementar:

| Tema | Propuesta | Etapa |
| --- | --- | --- |
| Etiquetas de ubicación | Siguen a Almacén avanzado | C1 |
| `platform/contacts` | A Compras mientras no haya otro consumidor de clientes | C2 |
