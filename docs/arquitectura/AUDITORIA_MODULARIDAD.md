# Auditoría de modularidad

> Reemplazada el 2026-12-05 por `docs/arquitectura/modularidad/` y el ADR 0109
> (MOD-A). Las letras MOD-A a MOD-E de la sección 7 ya no son las vigentes.

Fecha: 2026-12-01. Commit revisado: `2e9ab9c` (rama `pruebas`, igual a `main`).

Pregunta del fundador: ¿el código es realmente modular, de modo que cada empresa pague solo por los módulos que usa?

Esta auditoría **no cambia código**. Describe cómo está hoy, qué funciona, qué está acoplado y propone pasos. Ninguno se abre sin decisión del fundador.

## 1. Veredicto

| Aspecto | Calificación | En una línea |
| --- | --- | --- |
| Activar y quitar módulos por empresa | 9/10 | Funciona, con dependencias revisadas, servicios protegidos y datos en solo lectura al quitar. |
| Dirección de las dependencias | 9/10 | La plataforma nunca importa módulos; Inventario nunca importa otro módulo; nadie importa archivos internos de otro módulo. |
| Separación por dominios | 7/10 | Inventario guarda piezas que son de Producción y Compras, y los módulos leen tablas de otros. |
| Independencia técnica | 6/10 | Producción usa 48 funciones de Inventario y Calidad 32: la «API pública» de Inventario es en realidad su motor interno. |
| Pruebas por combinación de módulos | 6/10 | Los servicios y el menú se prueban sin cada módulo; las pantallas completas solo se revisan con todos los módulos. |

En resumen, **la modularidad comercial está bien resuelta** y la técnica es aceptable para el modelo de negocio. El riesgo no es que un cliente pueda usar lo que no pagó. El riesgo es que cada paso nuevo de Producción o Calidad termine tocando Inventario, y que Inventario siga creciendo.

## 2. Cómo se midió

- Contratos de cada módulo (`src/modules/*/contract.ts`), registro (`src/modules/registry`) y activación (`src/platform/billing/modules.ts`).
- Importaciones: un script recorrió `src/modules` y `src/app` y contó qué nombres usa cada módulo de otro.
- Acceso a tablas: el mismo recorrido buscó llamadas de Prisma (`.modelo.findMany(`, `.create(`…) y `lockRows(…, "modelo")` y las comparó con el área de cada tabla en `scripts/data-model.mjs`.
- Pantallas: qué páginas de una sección importan otro módulo y cómo deciden mostrarlo (`access.moduleState`).
- Pruebas: `tests/platform/module-activation.int.test.ts` (15 casos), `module-guard.int.test.ts` (21), `tests/{purchasing,production,quality}/module-guard.int.test.ts` y `src/app/(app)/navigation.int.test.ts`.

No se corrió la suite ni se recorrió la app en navegador.

## 3. Mapa de dependencias

### 3.1 Declaradas en los contratos

```text
Inventario (obligatorio, base)
├── Compras      dependsOn: inventory        uses: catalog, contacts
└── Producción   dependsOn: inventory        uses: catalog
    └── Calidad  dependsOn: production       uses: catalog
```

`activateModule` rechaza un módulo cuya dependencia no está activa y `deactivateModule` rechaza quitar uno del que depende otro activo, también de forma indirecta y también con dos peticiones a la vez (caso «removing Inventario while Compras is being activated…»).

### 3.2 Reales: importaciones de código

| Desde → hacia | Nombres | Archivos | Ejemplos |
| --- | --- | --- | --- |
| Compras → Inventario | 19 | 8 | `postReceiptEntry`, `postReturnExit`, `normalizeLotCode`, `parseSerialList`, `PRODUCT_HOLDS` |
| Producción → Inventario | 48 | 10 | `postProduction`, `reverseProduction`, `pickSources`, `holdStock`, `consumeReservation`, `planMaterialTakes`, `cancelLockedTasks`, `nextTaskNumber` |
| Calidad → Inventario | 32 | 2 | `writeStatusChange`, `applyReturnDecision`, `checkPlacement`, `createPutawayTasks`, `postDisposal`, `sendProducedToWait`, `settleProductionStored` |
| Calidad → Producción | 7 | 1 | `PRODUCTION_BATCH_PROCESS`, `reachesProductionReport`, `lineWaitOfReport` |
| Inventario → cualquier módulo | 0 | 0 | — |
| Plataforma → cualquier módulo | 0 | 0 | — |

Ninguna importación entra a un archivo interno de otro módulo: todas pasan por su `index.ts`, como pide `eslint-plugin-boundaries`.

### 3.3 Reales: tablas de otro módulo

Lo que no se ve en las importaciones se ve en la base. Cada módulo lee, y a veces bloquea o escribe, tablas que pertenecen a otro:

| Módulo | Tablas ajenas que usa | Dónde |
| --- | --- | --- |
| Inventario | `production_order` (candado), `production_order_line`, `production_report_line`, `production_request` (**escribe**: `cancelAskedFor`), `quality_inspection`, `purchase_receipt`, `purchase_order` | `issue.ts`, `tasks.ts`, `production-batch.ts`, `outbound-waits.ts`, `customer-returns.ts`, `traceability.ts`, `labels.ts` |
| Compras | `stock_balance`, `stock_movement_line`, `stock_minimum`, `stock_reservation` | `receipts.ts`, `returns.ts`, `suggestions.ts` |
| Producción | `warehouse_task` (candado), `stock_reservation`, `stock_hold`, `stock_movement(_line)`, `stock_balance`, `lot`, `serial_unit`, `outbound_line_wait`, **`quality_inspection`, `quality_inspection_result`** | `orders.ts`, `close.ts`, `reports.ts`, `requests.ts`, `rework.ts`, `recipes.ts` |
| Calidad | `stock_balance`, `lot`, `serial_unit`, `stock_hold_unit`, `customer_return(_line)` (candado), `production_report(_line)`, **`purchase_receipt_line`** | `inspections.ts` |

Lectura de la tabla:

- Que los módulos lean saldos, reservas y lotes de Inventario es lo esperado: Inventario es la base y todos dependen de él.
- **Inventario conoce Producción, Calidad y Compras por sus tablas.** No las importa, pero las lee, bloquea `production_order` y escribe `production_request`. Es la única escritura de un módulo sobre una tabla de otro y ya está anotada como excepción (WMS-79).
- **Producción lee tablas de Calidad**, aunque Calidad depende de Producción y no al revés. Con Calidad sin contratar esas tablas están vacías y todo funciona, pero la relación no está declarada.
- **Calidad lee recepciones de Compras** sin declarar ninguna relación con Compras.

## 4. Hallazgos

### M-1. Inventario tiene piezas que son de otros módulos (media)

Archivos de `src/modules/inventory` que existen solo por otro módulo:

| Archivo | Para qué módulo | Qué hace |
| --- | --- | --- |
| `production-entry.ts` | Producción | El movimiento `PRODUCTION` y su reversa. |
| `production-batch.ts` | Producción y Calidad | El documento de proceso «Lote producido» y «Se guardó». |
| `issue.ts` | Producción | Tareas «Surtir a producción». |
| `receipt-entry.ts` | Compras | La entrada de una recepción de compra. |
| `outbound-waits.ts` (parte) | Producción | Esperas de pedidos ligadas a solicitudes de producción. |

**Por qué está así:** toda escritura de existencias pasa por Inventario (candados, saldos, costo promedio, reconciliación). Es una decisión correcta para la integridad del inventario, y la plataforma lo exige (regla 13).

**El costo:** un cambio en Producción obliga a tocar Inventario, y quien lee Inventario encuentra código de módulos que su empresa quizá no contrató. Con una sola aplicación esto no es un problema de cobro, porque las pantallas y servicios de Producción siguen protegidos. Es un problema de mantenimiento.

### M-2. La interfaz pública de Inventario es demasiado amplia (media)

`@/modules/inventory` exporta lo que usa una pantalla (`listProducts`, `registerExit`…) y también el motor interno que solo deben usar otros módulos dentro de su transacción (`holdStock`, `consumeReservation`, `writeStatusChange`, `planMaterialTakes`, `nextTaskNumber`, `postProduction`…).

Nada impide que una pantalla de la app llame a uno de esos núcleos sin las comprobaciones de su servicio. Hoy no pasa: los núcleos piden un `tx` y los permisos los revisa quien los llama. Pero la regla vive solo en la documentación (por ejemplo, «`placementChecked` solo lo pasa `decideCore`»).

### M-3. Las relaciones opcionales no están declaradas (baja)

El contrato solo tiene `dependsOn` (obligatoria) y `uses` (`catalog`, `contacts`). No hay forma de decir «si Compras está activo, Calidad verifica sus recepciones» o «Producción lee las verificaciones de Calidad si existen». Esas relaciones existen en el código (sección 3.3) y solo se descubren leyéndolo.

### M-4. Inventario es un módulo muy grande (media)

| Módulo | Archivos `.ts` | Líneas |
| --- | --- | --- |
| Inventario | 134 | ~63,300 |
| Producción | 37 | ~13,500 |
| Compras | 26 | ~10,400 |
| Calidad | 15 | ~6,300 |

Inventario incluye funciones que cada empresa enciende o no, y que hoy vienen todas en el precio de Inventario (sección 5).

### M-5. Las pantallas no se prueban por combinación de módulos (media)

Lo que sí existe:

- Cada servicio de Compras, Producción y Calidad se llama en una empresa sin el módulo y debe rechazar (`module-guard`).
- El menú se prueba con «solo Inventario» y con módulos sueltos (`navigation.int.test.ts`).
- Cada página decide con `access.moduleState(...)` qué bloques pinta: la ficha del producto oculta «Receta» sin Producción e «Inspección» sin Calidad, y el pedido oculta la espera de producción sin Producción.

Lo que falta: `verify:ui`, `verify:a11y` y la cuenta demo usan **todos** los módulos. Nada recorre las pantallas de una empresa con solo Inventario, o con Inventario y Producción sin Calidad, para comprobar que no aparece un enlace, un aviso o un botón que lleve a algo no contratado.

### M-6. Puntos fuertes que conviene conservar

- La plataforma no importa módulos: recibe sus aportaciones por los registros (`src/modules/registry`: avisos, aprobaciones, procesos, búsqueda, ajustes, trabajos, webhooks, automatizaciones). Agregar un módulo no toca la plataforma.
- Cuando Inventario necesita algo de Producción usa una interfaz que entrega la app (`MakeToOrder`, `src/modules/registry/make-to-order.ts`), no una importación.
- Quitar un módulo nunca borra ni cancela: deja sus datos en solo lectura y avisa del trabajo abierto (`moduleOpenWork`).
- Un solo código para todos los clientes, con módulos encendidos por empresa. Sirve igual para el VPS propio de cada cliente y no hacen falta microservicios.

## 5. Clasificación de lo que hay

| Capa | Qué incluye | ¿Se cobra? |
| --- | --- | --- |
| **Plataforma** | Cuentas, empresas, equipo, permisos, alcance, almacenes y ubicaciones, catálogo de productos, contactos, archivos, avisos, aprobaciones, procesos, campos personalizados, terminales con PIN, API y webhooks, automatizaciones, búsqueda, bitácora | No: va con cualquier plan |
| **Inventario núcleo** | Existencias, entradas, salidas, reubicar, ajustes, saldo inicial, reversas, estados, lotes y series, reservas, conteos, mínimos, importar y exportar, etiquetas, pedidos de salida, surtido simple, embarques, devoluciones de clientes, traslados entre almacenes, tareas, incidencias, rastreo, resumen del día | Inventario |
| **Inventario avanzado** (ya existe; cada empresa lo enciende en Operación, apagado por omisión) | Acomodo por tareas (`inventory.putaway.mode`), tarimas (`containers.mode`), empaque (`packing.mode`), surtido por olas (`picking.mode`), cross-docking (`crossdock.mode`), reposición automática (`replenishment.mode`), capacidad estricta (`capacity.mode`); además conteos cíclicos, sugerencias de reubicación, indicadores y tableros, equipos del almacén | Hoy, dentro de Inventario |
| **Compras** | Proveedores, solicitudes, órdenes, recepciones, rechazos y devoluciones, sugerencias, reportes | Compras |
| **Producción** | Recetas, órdenes, solicitudes, reporte, merma, reproceso, cierre, pedido a producción, indicadores | Producción |
| **Calidad** | Planes, defectos, verificaciones, pérdidas, indicadores | Calidad |
| **Integración** (código de Inventario que existe por otro módulo) | `production-entry`, `production-batch`, `issue`, `receipt-entry`, parte de `outbound-waits` | Va con el módulo que la usa |

Hallazgo práctico: **cobrar aparte un «Almacén avanzado» casi no requiere mover código.** Esas funciones ya están detrás de un ajuste por empresa que viene apagado. Bastaría con que el ajuste solo pueda encenderse con el derecho del nuevo módulo.

## 6. Combinaciones que deben funcionar

| Combinación | ¿Permitida hoy? | Qué no debe verse | Cobertura actual |
| --- | --- | --- | --- |
| Solo Inventario | Sí | Compras, Recepción, Producción, Calidad, «Solicitar compra», bloques Receta e Inspección, esperas de producción | Servicios y menú |
| Inventario + Compras | Sí | Producción, Calidad | Servicios y menú |
| Inventario + Producción | Sí | Compras, Calidad; la verificación de lo producido la hace Almacén o Supervisor (`production.output.verify`) | Servicios y menú |
| Inventario + Producción + Calidad | Sí | Compras; las verificaciones de recepciones no aparecen | Servicios |
| Inventario + Compras + Producción | Sí | Calidad | Servicios |
| Todo | Sí | — | Servicios, menú y pantallas (demo) |
| Calidad sin Producción | No: la activación lo rechaza | — | `module-activation` |
| Compras o Producción sin Inventario | No: Inventario es obligatorio | — | `module-activation` |

Además, cada combinación debe probarse **al quitar** un módulo con trabajo abierto (solo lectura, nada se cancela).

## 7. Propuesta

Mantener una sola aplicación con módulos encendidos por empresa. No se proponen paquetes separados, microservicios ni bases por módulo: costarían más de lo que dan y pondrían en riesgo la integridad del inventario.

Lo que sí se propone, por etapas, cada una como paso propio con su ADR:

| Paso | Qué | Riesgo | Toca existencias |
| --- | --- | --- | --- |
| **MOD-A. Relaciones opcionales en el contrato** | Agregar al contrato `integratesWith` (por ejemplo, Calidad con Compras; Producción con Calidad) y una prueba que falle si un módulo lee tablas de otro que no declaró. Solo documenta lo que ya existe. | Bajo | No |
| **MOD-B. Pruebas por combinación** | Empresas de prueba para las seis combinaciones de la sección 6; recorrer las pantallas principales de cada una (con `verify:a11y` o una prueba que renderice) y comprobar que no aparece nada no contratado ni falla una página. | Bajo | No |
| **MOD-C. Separar la interfaz de Inventario** | Dos entradas: `@/modules/inventory` para pantallas y otra solo para módulos (los núcleos que reciben `tx`), con una regla de `eslint-plugin-boundaries` que impida a `src/app` usar la segunda. Sin cambiar lo que hace cada función. | Medio: muchas importaciones | No (solo de dónde se importa) |
| **MOD-D. Carpeta de integraciones dentro de Inventario** | Mover `production-entry`, `production-batch`, `issue`, `receipt-entry` y la parte de producción de `outbound-waits` a `src/modules/inventory/integrations/`, para que se vea qué existe por otro módulo. Siguen siendo de Inventario porque escriben existencias. | Medio | Mueve archivos que las escriben: revisor independiente |
| **MOD-E. «Almacén avanzado» como módulo (decisión comercial)** | Módulo `warehouse_advanced` que depende de Inventario; sus ajustes solo se encienden con su derecho; al quitarlo, los ajustes encendidos quedan como están mientras haya trabajo abierto y no se pueden volver a encender (mismo criterio de «nada se cancela al quitar»). | Medio | Indirectamente (decide modos de operación): revisor independiente |

Orden sugerido: MOD-B primero (da la red de seguridad), luego MOD-A, MOD-C y MOD-D. MOD-E solo si el fundador decide venderlo así.

Lo que no se recomienda:

- **Sacar las escrituras de existencias de Inventario** (que Producción escriba su propio movimiento). Rompería la regla de que el saldo solo cambia en un lugar, con sus candados y su reconciliación.
- **Hacer Inventario opcional.** Todo el producto es un WMS: sin existencias no hay compras ni producción que registrar.

## 8. Decisiones del fundador

1. ¿Se vende un «Almacén avanzado» aparte (MOD-E)? ¿Qué entra: acomodo, tarimas, empaque, olas, cross-docking, reposición, conteos cíclicos, reubicaciones, indicadores, equipos?
2. ¿Los indicadores y tableros son parte de Inventario o una «Analítica» aparte?
3. ¿Se abren MOD-A a MOD-D, y en qué orden?

Mientras no decida, nada de esto se implementa.
