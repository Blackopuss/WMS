# Matriz de responsabilidades

MOD-A · 2026-12-05 · ADR 0109. Dice de quién es cada cosa en la
arquitectura objetivo. Dónde está hoy cada archivo se ve en
`clasificacion-de-archivos.md`.

## 1. Por nivel

### Núcleo

| Área | Responsabilidad |
| --- | --- |
| Identidad | Cuentas, sesiones, dos pasos, recuperación, terminales con PIN, historial de accesos |
| Empresas y equipo | Empresa, membresías, invitaciones, roles, permisos, alcance, titularidad, acceso de soporte |
| Plan y módulos | Contrato y registro de módulos, guard, derechos, cupos, planes y pagos manuales |
| Configuración | Ajustes de operación por empresa, campos personalizados |
| Rastro | Bitácora de empresa y eventos de cuenta |
| Servicios | Archivos privados y fotos, correo, trabajos en segundo plano, avisos, aceptación de documentos, salud |
| Motores | Aprobaciones, procesos, búsqueda, automatizaciones, API y webhooks |
| Lugar mínimo | Almacén principal, «General», ubicaciones de sistema, mecanismo de alcance por lugar |

El núcleo no decide nada de negocio. Un motor recibe de cada módulo sus
tipos (de aprobación, de aviso, de documento) y no conoce ninguno.

### Consola interna

Personal del proveedor y sus roles, bitácora de plataforma, mesa de ayuda,
SLA, base de conocimiento, empresas y planes, demostraciones y monitoreo.

### Módulos

| Módulo | Responsabilidad | No le toca |
| --- | --- | --- |
| **Inventario** | Productos, presentaciones, unidades, categorías y marcas; existencias, entradas, salidas, saldo inicial, ajustes, reversas; estados; lotes y series; reservas y retenciones; mínimos; conteos manuales; costo promedio y valor; pedidos de salida, surtido simple, embarques, devoluciones de clientes; tareas, incidencias, equipos; importar, exportar, etiquetas, rastreo; desechar; verificación operativa básica; guía inicial; resumen del día | Jerarquía y varios almacenes; optimización; criterios de calidad; medir periodos |
| **Almacén avanzado** | Varios almacenes y traslados entre ellos; niveles, zonas, pasillos, racks; usos de ubicación; capacidad y restricciones; acomodo por tareas; tarimas y contenedores; empaque; olas; cross-docking; reposición; sugerencias de reubicación; conteos cíclicos con clasificación ABC; alcance por zona | Escribir existencias (lo hace Inventario) |
| **Analítica** | Tableros, periodos, comparación con el periodo anterior, vista por almacén, exportación de indicadores, rendimiento por persona, exactitud de conteos | Calcular sobre tablas ajenas: recibe indicadores aportados |
| **Compras** | Proveedores, producto-proveedor y costos, solicitudes, órdenes, envío por correo, recepciones, rechazos al recibir, devoluciones al proveedor, sugerencias, reportes de compra | — |
| **Producción** | Recetas, órdenes, solicitudes, surtir a producción, reporte, merma, reproceso, cierre, nomenclatura de lotes producidos | Verificar con criterios (Calidad) |
| **Calidad** | Planes de inspección, criterios de aceptación, muestreo, catálogo de defectos, evidencia obligatoria, liberación de cuarentena, autorización de pérdidas | Contar, mover o registrar existencias (Inventario) |

## 2. Lo que cambia de dueño

| Qué | Hoy | Objetivo | Etapa |
| --- | --- | --- | --- |
| Contrato de módulo, registro y guard | `platform/billing` | Área propia del núcleo | B |
| Productos, presentaciones, unidades | `platform/catalog` | Inventario | C2 |
| Jerarquía, niveles, capacidad, restricciones, varios almacenes | `platform/locations` | Almacén avanzado | C2 |
| Almacén principal, «General», ubicaciones de sistema, alcance | `platform/locations` | Núcleo (se queda) | — |
| Proveedores | `platform/contacts` | Compras | C2 |
| Acomodo, tarimas, empaque, olas, cross-docking, reposición, reubicaciones, conteos cíclicos, traslados entre almacenes | Inventario | Almacén avanzado | C1 (derecho), C2 (hojas) |
| Indicadores, tableros, exactitud, rendimiento | Inventario, Producción, Calidad | Analítica (anfitrión) + aportación de cada módulo | C1 (derecho), C2 (motor) |
| Verificación operativa básica | Calidad | Inventario | C2 |
| Qué impide archivar un almacén o un producto | Núcleo leyendo tablas de módulos | Aportación de cada módulo | B |
| Cifras de uso de la consola | `platform/billing/company-insights.ts` | Aportación de cada módulo | B |
| Catálogo de permisos y roles, propósitos de archivo, capacidades de la API, menú | Listas fijas en el núcleo | Declarado por cada módulo y ensamblado en el registro | B |

La matriz aprobada `docs/MATRIZ_ROLES_PERMISOS.md` sigue siendo la fuente de
verdad de permisos y roles. Cambia dónde se declara cada permiso en el
código, no quién aprueba la matriz.

## 3. Frontera entre Inventario y Calidad en la verificación

Condición del fundador (2026-12-05): Inventario no absorbe
responsabilidades de Calidad. Antes de mover nada se documentan las
operaciones afectadas, los datos y la compatibilidad histórica. Eso es esta
sección. El movimiento es de MOD-C2 y lleva revisor independiente, porque
toca código que escribe existencias.

### 3.1 Regla

| Inventario: qué pasó con las existencias | Calidad: si cumplen y por qué |
| --- | --- |
| Conteo | Criterios de aceptación |
| Verificación de cantidades (esperado contra contado) | Planes de inspección |
| Registro de existencias (retener, cambiar estado, desechar lo que falta) | Defectos |
| Destino operativo (disponible, dañado, rechazado, cuarentena, restauración; a qué lugar) | Muestreo |
| | Evidencias obligatorias |
| | Autorización de disposiciones especiales (pérdidas, liberar cuarentena) |

Una decisión de Inventario responde «cuántas hay y a dónde van». Una
decisión de Calidad responde «cumplen o no, según qué criterio, con qué
defectos y con qué evidencia». Calidad nunca escribe saldos; pide a
Inventario que los escriba.

### 3.2 Operaciones afectadas

Todas están hoy en `src/modules/quality/inspections.ts` (3,100 líneas) y
`inspection-rules.ts`.

| Operación | Qué hace | Dueño objetivo |
| --- | --- | --- |
| `getInspectionStart` | Lista lo que espera verificación por origen | Inventario; cada origen lo aporta su módulo |
| `startInspection` | Abre `IN-0001` y retiene con `holdStock` | Inventario |
| `startInspection`, parte de plan | Elige la versión vigente del plan y el tamaño de muestra | Calidad, por puerto |
| `decideInspection`, cantidades | Contadas + faltantes = esperado; nunca más de lo esperado | Inventario |
| `decideInspection`, destinos | `writeStatusChange` por destino, cambio de lugar, `checkPlacement`, tarea de acomodo | Inventario |
| `decideInspection`, faltantes | Causas «merma», «eran menos», «otra»; `postDisposal` al costo promedio | Inventario |
| `decideInspection`, criterios | Respuestas del plan (`judgeAnswer`), cuántas se revisaron, defectos, foto obligatoria al rechazar o mandar a cuarentena | Calidad, por puerto |
| `decideInspection`, cuarentena | Exige `quality.lot.release` | Calidad, por puerto |
| Autorización de pérdidas | Tipos `quality.loss` y `production.verification_loss`; `applyApprovedLoss` | El tipo de Calidad, Calidad; el de sin Calidad, el módulo que aporta el origen |
| `cancelInspection` | Suelta lo retenido | Inventario |
| `findInspectionDecision` | Respuesta perdida (INV-22) | Inventario |
| `listInspections`, `getInspection`, `countOpenInspections` | Lecturas | Inventario; Calidad agrega plan, respuestas y defectos |
| `reportVerifications` | Verificaciones de un reporte de producción | Producción lee por la interfaz de Inventario |
| Fotos | Propósitos `quality_inspection_photo` y `production_verification_photo` | La foto es de la verificación (Inventario); que sea obligatoria es de Calidad |
| Etapa «Verificación» del lote producido | `assertStagesDone` y `completeOperationStage` | Producción aporta la operación; Inventario la llama |
| `sendProducedToWait`, `createPutawayTasks` | Apartar para un pedido que espera; acomodo | Inventario (ya lo son) |

### 3.3 Puertos

Mismo patrón que `MakeToOrder`: Inventario define la interfaz, la app
entrega la implementación desde `src/modules/registry`.

| Puerto | Lo define | Lo aporta | Qué resuelve |
| --- | --- | --- | --- |
| Origen de verificación | Inventario | Producción («producido»), Compras («recibido»), Inventario («devuelto», «otro») | Qué espera verificación, con qué permiso se verifica sin Calidad y qué pasa al decidir en ese documento |
| Criterios de verificación | Inventario | Calidad | Antes de abrir: plan y muestra. Antes de decidir: qué falta responder, evidencia, permiso de cuarentena. Al decidir: guardar respuestas y defectos, dentro de la misma transacción |

Sin Calidad no hay criterios y la verificación es solo conteo y destino,
que es lo que hoy ya pasa.

### 3.4 Datos involucrados

No se renombra ni se borra ninguna tabla ni columna.

| Tabla o columna | Qué guarda | Dueño objetivo |
| --- | --- | --- |
| `quality_inspection`: `number`, `facilityId`, `productId`, `locationId`, `stockStatus`, `lotId`, `origin`, ids del origen, `openKey`, `expectedQuantity`, `unitCode`, `holdId`, `countedQuantity`, `state`, `startKey`, `decideKey`, `note`, quién y cuándo | El documento operativo | Inventario |
| `quality_inspection`: `byQuality`, `planVersionId`, `sampling`, `checkedQuantity` | Con qué criterio se verificó | Calidad |
| `quality_inspection_result` | Un renglón por destino o por causa de faltante, con su movimiento | Inventario |
| `quality_inspection_answer` | Respuestas a los puntos del plan | Calidad |
| `quality_inspection_defect` | Defectos encontrados | Calidad |
| `quality_plan*`, `quality_defect*` | Planes y catálogo | Calidad |
| `stock_hold` con fuente `quality_inspection` | Lo retenido mientras se verifica | Inventario |
| `evidence_photo.qualityInspectionId` | Fotos de la verificación | Inventario |
| `approval_request` de `quality.loss` y `production.verification_loss` | Pérdidas en espera | El módulo de cada tipo |

Las columnas de criterio se quedan en `quality_inspection` aunque sean de
Calidad: moverlas a otra tabla sería un cambio de esquema sin beneficio. La
regla se cumple en el código: Inventario no las lee ni las escribe; Calidad
las escribe por el puerto.

### 3.5 Compatibilidad histórica

| Aspecto | Qué se conserva |
| --- | --- |
| Tablas y columnas | Los mismos nombres. Sin migración de datos |
| Números | `IN-0001` sigue su consecutivo por empresa |
| Verificaciones ya decididas o canceladas | Se leen igual; `byQuality` sigue diciendo si las hizo Calidad |
| Verificaciones abiertas al desplegar | Se deciden o cancelan con las mismas reglas; lo retenido no cambia |
| Solicitudes de pérdidas pendientes | Conservan su tipo y su clave (`quality_inspection:<id>:loss`) |
| Fuente de retención | La cadena `quality_inspection` no cambia, aunque el dueño sea Inventario |
| Propósitos de archivo | `quality_inspection_photo` y `production_verification_photo` no cambian |
| Permisos | `quality.inspection.*`, `quality.lot.release` y `production.output.verify` significan lo mismo |
| Direcciones | `/calidad/verificar` y `/calidad/verificaciones/...` siguen respondiendo (los avisos y la bitácora guardan esos enlaces) |
| Bitácora y avisos | Las acciones y tipos ya escritos conservan su clave y su frase |
| Reconciliación | `reconcileStock` sigue comparando retenciones con `source: "holds"` |

### 3.6 Lo que este movimiento no hace

- No cambia el comportamiento. Sin Calidad, hoy solo lo producido pasa por
  este documento; lo recibido y lo devuelto se deciden con «Cambiar estado»
  o con la devolución. Extender la verificación básica a lo recibido y lo
  devuelto sería una función nueva y una decisión aparte.
- No da a Inventario planes, defectos, muestreo ni reglas de evidencia.
- No cambia cómo se mueven las existencias, los candados ni la
  idempotencia.

### 3.7 Cómo se vigila

Una prueba de arquitectura (MOD-D1, endurecida en C2) falla si:

- Un archivo de Inventario lee o escribe `quality_plan*`, `quality_defect*`,
  `quality_inspection_answer`, `quality_inspection_defect` o las columnas de
  criterio.
- Un archivo de Calidad escribe saldos, movimientos, retenciones o
  `quality_inspection_result`.
