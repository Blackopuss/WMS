# Defectos y observaciones registrados

MOD-D1 y MOD-B · 2026-12-05 · ADR 0109. Lo que las pruebas encontraron y
qué pasó con cada cosa. MOD-D1 registró los defectos sin corregirlos
(condición del fundador). MOD-B corrigió los dos, con la evidencia de
abajo. Un defecto no sale de esta tabla: cambia de estado.

## Defectos

| # | Gravedad | Defecto | Estado | Evidencia |
| --- | --- | --- | --- | --- |
| D-01 | Media | Un módulo seguía «activo» cuando el módulo del que depende ya había vencido. Las dependencias solo se validaban al activar, quitar o asignar un plan (E-50) | **Corregido en MOD-B** | El estado se calcula en cada lectura con las dependencias declaradas (`src/platform/entitlements/module-relations.ts`, `entitlements.ts`). La prueba que MOD-D1 dejó como falla esperada rompió la corrida al corregirse («Expect test to fail») y pasó a prueba normal con la misma comprobación (`lifecycle.int.test.ts`). Escenarios reales en `dependencies.int.test.ts` y `processes.int.test.ts`. Detalle en `informe-mod-b.md` |
| D-02 | Baja | Se podía crear una llave de la API con capacidades de un módulo que la empresa no tiene, incluso en una empresa sin plan. La llave no leía nada: sus rutas respondían 404 | **Corregido en MOD-B** (la parte de derechos). Que cada módulo declare sus capacidades (E-13) sigue pendiente para MOD-B2 | `createApiKey` rechaza la capacidad cuando la empresa no tiene ninguno de sus módulos, y la pantalla no la ofrece (`capabilityIsContracted`). `api.int.test.ts`: rechazo con Inventario solo y sin plan, «Ver costos» con un solo módulo, módulo en solo lectura, y el 404 para llaves anteriores a la regla |

| D-03 | Baja | Crear varias empresas en el mismo instante puede terminar una de las altas con un interbloqueo de la base («write conflict or a deadlock») al dar de alta «General» (`ensureDefaultLocation`, llamado por `createOrganization`). El alta que falla se revierte entera; no deja datos a medias | **Corregido (alternativa A, aprobada por el fundador el 2026-12-05; resultado aprobado el 2026-12-05).** Etapa propia, separada de MOD-B2 y MOD-C1. Diagnóstico y resultado en `diagnostico-d-03.md` | Causa aislada: `createOrganization` corre en REPEATABLE READ y la lectura del disparador `location_tree_insert` deja un candado compartido sobre el hueco al final del índice `(organizationId, id)` de `location`, que comparten todas las empresas nuevas. Registro de interbloqueos de MySQL, `data_locks` y tres experimentos: flujo real, 64 fallas en 196 altas; mismos pasos en READ COMMITTED, 0 en 196; flujo real sin ese disparador, 0 en 196. Con dos a la vez falla entre una de cada cinco y una de cada tres rondas (la primera medición, 0 de 20, no era representativa); con cuatro o más, en todas las rondas. No se dejó como prueba de falla esperada porque con dos a la vez no falla siempre. **Corrección:** la transacción de `createOrganization` se abre con `LOCKING_TRANSACTION` (READ COMMITTED); sin cambios de esquema, disparadores ni reintentos. `tests/platform/organization-creation-concurrency.int.test.ts` (2, 4, 8 y 16 altas a la vez, 196 por corrida, contra MySQL real) falla 4 de 4 con el código anterior, pasa con la corrección en 20 corridas seguidas (3,920 altas, ninguna falla ni empresa a medias) y vuelve a fallar al deshacer el cambio. `isolation.int.test.ts` y `dependencies.int.test.ts` vuelven a crear sus empresas a la vez. Queda sin cubrir quien llame a `ensureDefaultLocation` desde otra transacción en REPEATABLE READ (tres scripts y el ayudante de pruebas `createTestOrganization`): la alternativa A+ no está aprobada |

### Cómo se reproducían

- **D-01:** empresa con Inventario; se activa Producción con vigencia hasta
  mañana y Calidad sin fecha de fin. Pasada la fecha, Producción quedaba en
  solo lectura y Calidad seguía activa.
- **D-02:** `createApiKey` con `purchase_orders.read` en una empresa con
  solo Inventario.

## Excepciones nuevas que encontró la prueba de arquitectura

| # | Qué | Detalle |
| --- | --- | --- |
| E-34 | Producción bloquea `warehouse_task` | `production/close.ts` toma el candado de las tareas antes de cancelarlas con `cancelLockedTasks`. No estaba en la lista de MOD-A. Ya está en `excepciones.md` |
| E-13 (ampliada) | `platform/api/http.ts` nombra `inventory.cost.read` | Se sumó al mismo número |
| E-16 (ampliada) | `platform/locations/locations.ts` y `custom-values.ts` exigen `inventory.location.read` | Se sumaron al mismo número |

## Observaciones (no son defectos)

| # | Observación | Por qué importa |
| --- | --- | --- |
| O-1 | Leer la ubicación «General» (`getDefaultLocation`, en el núcleo) exige el módulo Inventario: en una empresa sin plan responde «módulo no contratado» | Confirma E-16: `platform/locations` es en la práctica código de Inventario. Al partirlo (MOD-C2), el lugar mínimo del núcleo no debe exigir un módulo |
| O-2 | La regla que oculta «Tareas» a quien solo hace etapas de proceso vive en el layout de la app y no en `visibleNavItems` | La prueba tuvo que repetir esa regla. Al mover el menú a aportaciones (MOD-B) conviene que quede en un solo lugar |
| O-3 | `reportVerifications` responde `null` en vez de rechazar cuando la persona no puede leer | Es intencional y consistente; el barrido de servicios protegidos no lo cuenta |
| O-4 | La API responde 404, no 403, para una ruta de un módulo no contratado | Es a propósito: no revela qué módulos existen. Queda fijado por la prueba |
| O-5 | Diez servicios del módulo Calidad atienden a empresas con Producción y sin Calidad (verificación de lo producido) | Es E-53, ya listada. La prueba de combinaciones fija exactamente cuáles son |
| O-6 | La tabla de integraciones del ADR 0109 listaba las de Analítica solo desde Analítica | La validación nueva del registro exige que una integración la declaren los dos lados (o que el otro dependa del primero) y la rechazó al armar el grafo objetivo en una prueba. Se corrigió la tabla del ADR; no había código afectado |
| O-7 | Un cambio hecho a mano en un proceso (quitar un módulo, registrar un pago) tarda hasta 15 s en verse en otro | Es E-58, ya documentada. MOD-B lo comprobó con dos procesos reales y no lo cambia: los vencimientos por fecha no dependen de esa caché |
| O-8 | La consola trata como contratado un módulo que espera a su dependencia | Lo precarga en el formulario de plan y avisa de su trabajo abierto (`grantedModules`). Si usara el estado efectivo, guardar el plan tal cual terminaría en silencio el derecho de ese módulo: lo encontró el revisor independiente y se corrigió dentro de MOD-B, con su prueba |
| O-9 | El permiso `inventory.dashboard.read` está concedido a siete roles y ningún código lo comprueba | Encontrado al preparar el plan de MOD-C1 (2026-12-05): solo aparece en `src/platform/authorization/catalog.ts` y en la matriz («Panel»). No da acceso a nada. No se corrige en la reorganización: retirarlo cambia la matriz aprobada y es una decisión del fundador (`plan-mod-c1.md`, D-12) |

## Cómo se registra un defecto nuevo

1. Se agrega aquí con su número, gravedad y cómo se reproduce.
2. Si se puede escribir como prueba, se escribe con `it.fails` y el número
   en el nombre: así la suite queda en verde, el defecto queda vivo en el
   código y la prueba avisa cuando alguien lo corrige.
3. No se corrige dentro de una etapa que no lo tenga en su alcance.
