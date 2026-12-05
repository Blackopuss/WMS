# Defectos y observaciones registrados

MOD-D1 · 2026-12-05 · ADR 0109. Lo que las pruebas de MOD-D1 encontraron.
**Nada de esto se corrigió en MOD-D1** (condición del fundador: registrar
cada defecto, sin corregirlo en silencio). Cada uno dice dónde quedó
registrado y en qué etapa se propone corregir.

## Defectos

| # | Gravedad | Defecto | Cómo se reproduce | Dónde quedó registrado | Etapa propuesta |
| --- | --- | --- | --- | --- | --- |
| D-01 | Media | Un módulo sigue «activo» cuando el módulo del que depende ya venció. Las dependencias solo se validan al activar, quitar o asignar un plan; el estado de cada módulo se calcula por separado (E-50) | Empresa con Inventario; se activa Producción con vigencia hasta mañana y Calidad sin fecha de fin. Pasada la fecha, Producción queda en solo lectura y Calidad sigue activa | `tests/modularity/lifecycle.int.test.ts`, como falla esperada (`it.fails`): el día que se corrija, esa prueba avisa y se le quita la marca | MOD-B (estado efectivo) |
| D-02 | Baja | Se puede crear una llave de la API con capacidades de un módulo que la empresa no tiene, incluso en una empresa sin plan. La llave no lee nada de ese módulo: sus rutas responden 404 | `createApiKey` con `purchase_orders.read` en una empresa con solo Inventario | `tests/modularity/api.int.test.ts` lo ejerce y comprueba el 404. No hay fuga de datos | MOD-B (capacidades declaradas por cada módulo y filtradas por derecho) |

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

## Cómo se registra un defecto nuevo

1. Se agrega aquí con su número, gravedad y cómo se reproduce.
2. Si se puede escribir como prueba, se escribe con `it.fails` y el número
   en el nombre: así la suite queda en verde, el defecto queda vivo en el
   código y la prueba avisa cuando alguien lo corrige.
3. No se corrige dentro de una etapa que no lo tenga en su alcance.
