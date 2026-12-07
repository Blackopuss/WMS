# Mapa definitivo de dependencias

MOD-A · 2026-12-05 · ADR 0109. Describe cómo está hoy y cómo debe quedar.
Nada de esto está implementado todavía.

## 1. Mapa actual (commit `d797696`)

### 1.1 Declarado en los contratos

```text
Inventario (obligatorio, base)
├── Compras      dependsOn: inventory
└── Producción   dependsOn: inventory
    └── Calidad  dependsOn: production
```

### 1.2 Real, por importaciones (lo que ESLint vigila)

| Desde → hacia | Nombres | Archivos |
| --- | --- | --- |
| Compras → Inventario | 19 | 8 |
| Producción → Inventario | 48 | 10 |
| Calidad → Inventario | 32 | 2 |
| Calidad → Producción | 7 | 1 |
| Inventario → cualquier módulo | 0 | 0 |
| Núcleo → cualquier módulo | 0 | 0 |
| App → Inventario / Producción / Compras / Calidad | 369 / 84 / 54 / 41 | 113 / 31 / 21 / 13 |

Todas pasan por `index.ts`. No hay importaciones a archivos internos de
otro módulo ni ciclos de importación entre módulos.

### 1.3 Real, por datos (lo que nadie vigila)

| Quién | Tablas ajenas | Cómo | Dónde |
| --- | --- | --- | --- |
| Núcleo › `locations` | 16 tablas de Inventario, Compras, Producción y Calidad | Lee (qué impide archivar) | `facilities.ts`, `hierarchy.ts` |
| Núcleo › `catalog` | Saldos, líneas de movimiento, reservas, tareas, líneas de conteo, filas de salidas importadas, líneas de orden y de recepción de compra | Lee (qué impide archivar o cambiar un producto) | `products.ts` |
| Núcleo › `billing` | Pedidos, movimientos, órdenes de producción y de compra | Lee (cifras de la consola) | `company-insights.ts` |
| Inventario | `production_order` (candado), `production_order_line`, `production_report_line`, `production_request` (escribe) | Lee, bloquea y escribe | `issue.ts`, `tasks.ts`, `production-batch.ts`, `outbound-waits.ts` |
| Inventario | `purchase_receipt`, `purchase_order` | Lee | `labels.ts`, `traceability.ts` |
| Inventario | `quality_inspection` | Lee | `customer-returns.ts`, `production-batch.ts` |
| Producción | `warehouse_task`, `stock_reservation` | **Escribe sin pasar por Inventario** | `orders.ts` (cancelar orden) |
| Producción | Saldos, movimientos, lotes, series, mínimos, retenciones, esperas de pedido | Lee | `close.ts`, `reports.ts`, `requests.ts`, `rework.ts`, `scrap.ts` |
| Producción | `quality_inspection`, `quality_inspection_result` | Lee | `close.ts`, `recipes.ts`, `reports.ts` |
| Calidad | Saldos, lotes, series, retenciones, devoluciones de clientes (candado) | Lee y bloquea | `inspections.ts` |
| Calidad | `production_report`, `production_report_line` | Lee | `inspections.ts` |
| Calidad | `purchase_receipt_line` | Lee | `inspections.ts` |

### 1.4 Dentro del núcleo

Diez áreas forman un ciclo: `auth`, `authorization`, `billing`,
`custom-fields`, `locations`, `notifications`, `settings`, `staff`,
`tenancy` y `terminals`. Pares que se importan entre sí:

- `auth` ↔ `notifications`
- `auth` ↔ `terminals`
- `authorization` ↔ `notifications`
- `billing` ↔ `locations`
- `billing` ↔ `settings`

La causa principal: `billing` tiene el contrato de módulo y el guard
(`defineModule`, `assertModulePermission`) junto con planes, pagos y
consola. `catalog`, `locations`, `custom-fields` y `settings` lo importan
solo por el guard.

## 2. Mapa objetivo

```text
NÚCLEO (no conoce ningún módulo)
  Identidad   auth · tenancy · authorization · terminals
  Comercial   modules (contrato, registro, guard) · entitlements · billing
  Servicios   audit · settings · files · email · jobs · notifications · legal · ops
  Motores     approvals · processes · custom-fields · search · automations · api
  Lugar       almacén principal · «General» · ubicaciones de sistema · alcance

CONSOLA INTERNA   staff · support · knowledge · consola de planes

MÓDULOS
  inventory (base)
  ├── warehouse    dependsOn inventory
  ├── analytics    dependsOn inventory
  ├── purchasing   dependsOn inventory
  ├── production   dependsOn inventory
  └── quality      dependsOn inventory
```

El dibujo de arriba y las tablas 2.1 y 2.2 son el **objetivo**. Lo que ya
está hecho y lo que falta se separa en 2.0.

### 2.0 Qué está implementado y qué sigue siendo objetivo (al cierre de MOD-C1)

**a) Implementado.** MOD-B (aprobada el 2026-12-05) puso el mecanismo
completo: `dependsOn`, `integratesWith` y `conflictsWith` en el contrato,
validados por el registro; estado efectivo; rechazo de incompatibles al
activar y al asignar plan. MOD-C1 (ADR 0110) cambió los contratos reales a
los seis módulos del objetivo. Las relaciones de hoy, fijadas por
`tests/modularity/contracts.int.test.ts`:

| Módulo | `dependsOn` | `integratesWith` |
| --- | --- | --- |
| Inventario | — | Producción |
| Almacén avanzado | Inventario | Compras, Producción, Calidad |
| Analítica | Inventario | — |
| Compras | Inventario | Calidad, Almacén avanzado |
| Producción | Inventario | Calidad, Almacén avanzado |
| Calidad | Inventario | Producción, Compras, Almacén avanzado |

Analítica declara además `whenLapsed: "closed"`: con su derecho vencido
no se leen ni se exportan sus indicadores (D-6). Con los seis contratos el
registro da 32 combinaciones válidas (`combinations.int.test.ts`); de las
cuatro de MOD-B, solo las dos de Calidad sin Producción son nuevas.

**b) Lo que cambió en MOD-C1.**

| Qué | Antes | Ahora |
| --- | --- | --- |
| Calidad | Dependía de Producción (E-52) | Depende solo de Inventario; integra Producción, Compras y Almacén avanzado de forma opcional. Lo producido le llega por un puerto (ADR 0110, sección 4) |
| Almacén avanzado | Funciones dentro de Inventario | Módulo propio con sus 9 permisos `warehouse.*`, sus 14 ajustes, dos rondas y dos avisos (las claves no cambiaron) y la segunda llave en sus puntos de creación |
| Analítica | Una pantalla de indicadores por módulo | Módulo propio con sus 5 permisos `analytics.*`; las pantallas siguen en su sección |

Las pruebas de MOD-B que dependían de que Calidad necesitara Producción
(un derecho que espera a una dependencia que no es la base) siguen
corriendo con ese grafo declarado como grafo de prueba
(`tests/setup/legacy-graph.ts`): el mecanismo se sigue probando aunque los
contratos reales ya no tengan esa relación.

**c) Integraciones opcionales: declaradas, funcionando o pendientes.**

| Entre | Declarada en el contrato | Código de la integración |
| --- | --- | --- |
| Inventario + Producción | Sí (MOD-B) | Funciona por un puerto (`MakeToOrder`). Quedan lecturas y una escritura directas (E-31, E-32, E-40) que se retiran en MOD-C2 |
| Compras + Calidad | Sí, por los dos lados (MOD-B) | La función existe (verificar lo recibido) y Calidad opera sin Compras, pero lee una tabla de Compras directamente (E-45): falta el puerto, MOD-C2 |
| Producción + Calidad | Sí, por los dos lados (MOD-C1) | Funciona por el puerto `ProducedOrigin` (interfaz en Inventario, implementación en Producción, entregada por el registro). Calidad ya no importa Producción ni lee sus tablas |
| Almacén avanzado + Compras, + Producción, + Calidad | Sí, por los dos lados (MOD-C1) | Los ganchos siguen dentro de Inventario, detrás de ajustes que se leen apagados sin el módulo (ajuste efectivo). Su código pasa a `src/modules/warehouse` en MOD-C2 |
| Analítica + cada módulo | No: Analítica no declara integraciones | Los indicadores leen las tablas operativas de cada módulo desde su propio módulo. MOD-C2 |

### 2.1 Dependencias obligatorias (objetivo)

| Módulo | Depende de | Por qué es técnica y no comercial |
| --- | --- | --- |
| Inventario | — | Es la base: productos y existencias |
| Almacén avanzado | Inventario | Organiza y optimiza existencias que son de Inventario |
| Analítica | Inventario | Sin un módulo operativo no hay nada que medir, e Inventario es el único que siempre está |
| Compras | Inventario | Una recepción es una entrada de existencias |
| Producción | Inventario | Consume y produce existencias |
| Calidad | Inventario | Lo que inspecciona son existencias en inspección |

En el objetivo no queda ninguna dependencia entre módulos opcionales. Hoy
queda una: Calidad depende de Producción, hasta MOD-C1.

### 2.2 Integraciones opcionales (objetivo)

Solo corren con los dos módulos activos. Con uno apagado, la función no se
ofrece y nada falla.

| Entre | Qué se enciende | Estado hoy |
| --- | --- | --- |
| Inventario + Producción | Pedido del cliente a producción y embarque (WMS-79) | Ya es un puerto (`MakeToOrder`). Declarada en el contrato desde MOD-B |
| Almacén avanzado + Compras | Recibir en tarima, cross-docking al recibir, acomodo de lo recibido | Detrás de ajustes apagados por omisión |
| Almacén avanzado + Producción | Varias áreas de producción, acomodo de lo producido, capacidad del área | El área única exige hoy la jerarquía (H-1) |
| Almacén avanzado + Calidad | Ubicaciones de cuarentena y de restauración | Opcional hoy |
| Compras + Calidad | Verificar con plan lo recibido | Declarada en los dos contratos desde MOD-B; funciona sin Compras |
| Producción + Calidad | Verificar con plan lo producido; etapa «Verificación» del lote | Hoy es `dependsOn` del lado de Calidad (hasta MOD-C1); Producción la declara como integración desde MOD-B |
| Analítica + cada módulo | Ese módulo aporta sus indicadores | Hoy cada módulo tiene su pantalla de indicadores |

### 2.3 Incompatibilidades

Ninguna. El contrato tiene `conflictsWith` desde MOD-B: el registro exige que la declaren los dos lados, y activar un módulo o asignar un plan con dos incompatibles se rechaza.

### 2.4 Servicios del núcleo que usa cada módulo

| Módulo | Servicios |
| --- | --- |
| Inventario | Permisos y alcance, ajustes, archivos, avisos, aprobaciones, procesos, campos personalizados, búsqueda, automatizaciones, API y webhooks, trabajos, bitácora, lugar mínimo |
| Almacén avanzado | Permisos y alcance, ajustes, avisos, trabajos, bitácora, lugar mínimo |
| Analítica | Permisos y alcance, archivos (exportación), bitácora |
| Compras | Permisos y alcance, ajustes, archivos, correo, avisos, aprobaciones, búsqueda, automatizaciones, API y webhooks, trabajos, bitácora |
| Producción | Permisos y alcance, ajustes, archivos, avisos, aprobaciones, procesos, búsqueda, bitácora |
| Calidad | Permisos y alcance, ajustes, archivos, avisos, aprobaciones, procesos, bitácora |

## 3. Combinaciones

Inventario es obligatorio y los otros cinco son libres: 32 combinaciones
válidas, más «solo núcleo» (una empresa sin plan).

| Combinación | Válida | Prueba |
| --- | --- | --- |
| Solo núcleo | Sí | Recorrido completo |
| Inventario | Sí | Recorrido completo |
| Inventario + Almacén avanzado | Sí | Recorrido completo |
| Inventario + Analítica | Sí | Recorrido completo |
| Inventario + Almacén avanzado + Analítica | Sí | Recorrido completo |
| Inventario + Compras | Sí | Recorrido completo |
| Inventario + Producción | Sí | Recorrido completo |
| Inventario + Compras + Calidad | Sí | Recorrido completo |
| Todo | Sí | Recorrido completo |
| Las otras 24 | Sí | Barrido automático generado desde el registro |
| Cualquier módulo sin Inventario | No | La activación lo rechaza |

Ejemplos de operaciones por combinación:

| Combinación | Funciona | No se ofrece |
| --- | --- | --- |
| Solo núcleo | Entrar, equipo, roles, «Mi plan», configuración de la empresa | Todo lo operativo |
| Inventario | Producto, entrada, salida, ajuste, pedido, surtido, embarque, devolución de cliente, conteo manual, lotes y series, importar, etiquetas, equipos, tareas, incidencias | Crear ubicaciones o almacenes, olas, tarimas, acomodo, reposición, indicadores |
| + Almacén avanzado | Segundo almacén, zonas y racks, traslado entre almacenes, acomodo con recomendación, ola de surtido, reposición, conteo cíclico | Indicadores |
| + Analítica | Indicadores de salidas, rotación, pedidos a tiempo, exactitud de conteos | Indicadores por zona o de acomodo |
| + Almacén avanzado + Analítica | Lo anterior, más rendimiento por zona y tiempo de acomodo | Compras, Producción, Calidad |
| + Compras | Proveedor, orden, recepción en «General», rechazo, devolución al proveedor | Recibir en tarima, cross-docking |
| + Producción | Receta, orden, reporte en el área de sistema, verificación básica, cierre | Planes de inspección, varias áreas |
| + Compras + Calidad | Plan de inspección, verificar lo recibido con defectos y muestreo, rechazar y devolver | Verificación de lo producido |
| Todo | Todo | — |

## 4. Dependencias ocultas encontradas

| # | Dependencia | Efecto hoy | Solución | Etapa |
| --- | --- | --- | --- | --- |
| H-1 | Producción → jerarquía de ubicaciones: una orden exige un área de uso «Producción» (`areaOf`), «General» no cambia de uso y cualquier otra ubicación lleva nivel | Sin Almacén avanzado no se podría producir | Área de producción de sistema por almacén, como «Preparación» | C1 |
| H-2 | Producción sin Calidad → servicio y tablas de Calidad para verificar lo producido | Funciona; la propiedad está invertida | Verificación básica en Inventario, criterios en Calidad | C2 |
| H-3 | Calidad → Producción (`dependsOn`) | Quien solo inspecciona lo que recibe tendría que pagar Producción | `dependsOn: inventory`, Producción como integración | C1 |
| H-4 | «Preparación» nace con un nivel de la jerarquía y toda empresa nace con tres niveles | Inofensivo; ata la base a la jerarquía | Las ubicaciones de sistema nuevas no llevan nivel | C1 |
| H-5 | La guía inicial ofrece el paso «Tus ubicaciones» | En la base llevaría a algo no contratado | El paso lo aporta Almacén avanzado | C1 |
| H-6 | Indicadores por zona y de acomodo | Solo tienen sentido con Almacén avanzado | Los aporta ese módulo a Analítica | C2 |

Sin problema encontrado:

- Compras recibe en «General» sin Almacén avanzado.
- Calidad opera sin Compras.
- El alcance por zona y el cambio de almacén quedan sin efecto con un solo
  almacén (sin filas de alcance no hay límite).
- «Cambiar de lugar» ya avisa cuando no hay dos ubicaciones.

## 5. Comprobación ejecutada

El 2026-12-05, contra MySQL 9.4 local, sin cambiar el repositorio:

- 209 pruebas existentes en verde: activación y guard de módulos, menú por
  módulos, registro, pedidos y casos de fase 1 con solo Inventario,
  recepciones, reporte y cierre de producción, verificaciones de Calidad.
- Un recorrido temporal, fuera del repositorio, con solo Inventario y solo
  «General»: producto, entrada, salida, pedido, liberación, surtido,
  embarque, conteo aplicado y ajuste. `reconcileStock` y `reconcileValue`
  quedaron vacíos y no se escribió ninguna fila de tarimas, olas,
  reposición, capacidad, acomodo, Compras, Producción ni Calidad.
- H-1 y H-2 reproducidos; Calidad sin Compras comprobado.

**Esto no es una validación completa.** No se corrió la suite entera ni las
pantallas en navegador, y «sin Almacén avanzado» se simuló con lo avanzado
apagado, porque el módulo todavía no existe. La validación es MOD-D1 y
MOD-D2 (`etapas.md`).
