# Etapas, pruebas y criterios de aceptación

MOD-A · 2026-12-05 · ADR 0109. Orden aprobado por el fundador:
**MOD-A → MOD-D1 → MOD-B → D-03 → MOD-C1 → MOD-C2 → MOD-D2**, con MOD-B2
sin fecha. Cada etapa termina con su informe y espera aprobación. MOD-A,
MOD-D1, MOD-B y D-03 están aprobadas (D-03, el 2026-12-05). MOD-C1 se
implementó el 2026-12-07 en `Reacomodo` con la autorización del fundador
(ADR 0110, sección 14) y **espera su aprobación**; la migración de derechos
está escrita y no se ejecutó (pide autorización aparte). MOD-B2, MOD-C2 y
MOD-D2 no están abiertas.

Reglas de todas las etapas (fundador, 2026-12-01 y 2026-12-05):

- La suite existente se conserva. Ninguna prueba se elimina ni se debilita
  para que la suite pase.
- Las pruebas de integración van contra MySQL real, sin mocks.
- Una prueba no pasa solo por responder 200.
- No se mueve un archivo sin pruebas de regresión que lo cubran.
- No se toca el núcleo de movimientos y existencias.
- No se cambia el esquema sin aprobación; lo aprobado es solo de expansión.
- Lo que toca seguridad, permisos o existencias lo lee un revisor
  independiente antes de unir.
- `npm run check` y `npm run build` pasan antes de subir código.
- CI: el límite del trabajo es de 40 minutos (`timeout-minutes`, fundador,
  2026-12-05: una máquina lenta de GitHub llevó la corrida a 27 min 29 s
  con el límite en 30). Es lo único autorizado: no se reorganizan
  trabajos, no se paralelizan pruebas ni se reduce la cobertura.
- Si cambia el alcance, se detiene y se consulta.

## 1. Estrategia de pruebas

| Nivel | Qué demuestra | Etapa en que nace |
| --- | --- | --- |
| T0 Línea base | La suite actual completa en verde antes de tocar nada, y una foto de lo que no debe cambiar sin querer: nombres exportados por cada módulo, rutas, matriz de permisos y esquema | D1 |
| T1 Arquitectura | Falla si el núcleo toca una tabla de módulo, si un módulo toca tablas de otro que no declaró, si aparece una escritura cruzada o si crece el ciclo del núcleo. Su lista de permitidos es `excepciones.md` y solo puede bajar | D1 |
| T2 Contratos | Dependencias, integraciones, incompatibilidades y estado efectivo. Cada permiso, ajuste, ronda, trabajo, aviso, fuente de búsqueda, tipo de aprobación, documento de proceso, evento de webhook, automatización y propósito de archivo tiene un solo módulo dueño | D1 (lo de hoy), B (lo nuevo) |
| T3 Matriz de combinaciones | Para cada combinación generada desde el registro: los servicios de los módulos apagados rechazan; ninguna acción ni ruta responde 500; ninguna pantalla enlaza a una ruta de un módulo apagado; el recorrido propio de la combinación termina con `reconcileStock` y `reconcileValue` vacíos | D1 (4 módulos), C1 y D2 (6 módulos) |
| T4 Ciclo de vida | Activar sin dependencia; quitar con dependientes; quitar con trabajo abierto (mismas filas antes y después, lo abierto se termina, nada nuevo se crea); reactivar; vencimiento de una dependencia; dos cambios a la vez | D1 (lo de hoy), B |
| T5 Aislamiento | Dos empresas con módulos distintos a la vez: ninguna alcanza datos ni módulos de la otra | D1 |
| T6 Permisos | Rol por combinación, casos negativos, sesión de PIN, llave de API y soporte | D1 (lo de hoy), C1 |
| T7 Integridad | Saldos, valor, retenciones y tarimas cuadran tras cada recorrido y tras activar o quitar un módulo | D1 |
| T8 API | `/api/v1` por combinación contra su OpenAPI; con el módulo apagado, prohibido | D1 |
| T9 Integraciones opcionales | Cada integración de `dependencias.md` (2.2) probada con los dos módulos, con uno y con ninguno | B y C1 |
| T10 Regresión | La suite completa en verde en cada etapa; el número de pruebas no baja | Todas |
| T11 Navegador | Playwright sobre la app compilada en tres combinaciones (solo Inventario, Inventario + Almacén avanzado + Analítica, todo): sin enlaces muertos, `verify:ui` y `verify:a11y` | D2 |

## 2. Etapas

### MOD-A · Auditoría y documentación

Aprobada por el fundador el 2026-12-05.

| | |
| --- | --- |
| Archivos | Solo `.md`: `docs/adr/0109-arquitectura-modular.md` y `docs/arquitectura/modularidad/` |
| Cambios | Ninguno en código, esquema ni derechos |
| Depende de | — |
| Riesgos | Ninguno técnico |
| Pruebas | Ninguna nueva |
| Aceptación | El fundador aprueba el ADR, el mapa de dependencias, la matriz de responsabilidades, la clasificación, la estrategia de migración, las excepciones y estos criterios |
| Reversión | Revertir el commit |

### MOD-D1 · Red de seguridad

Aprobada por el fundador el 2026-12-05. Resultado en `informe-mod-d1.md`.

| | |
| --- | --- |
| Archivos | `tests/`, scripts de prueba y, si hace falta, la lista de la regla de ESLint (E-57). Ningún archivo de `src/` cambia de comportamiento |
| Cambios | Empresa de prueba por combinación; T0, T1, T2, T3, T4, T5, T6, T7 y T8 sobre los cuatro módulos de hoy; mapa ruta → módulo; prueba de que el código actual ignora un derecho de módulo desconocido |
| Depende de | MOD-A aprobado |
| Riesgos | La corrida tarda más. Puede destapar defectos (E-50: una dependencia vencida) que se anotan y no se corrigen en esta etapa |
| Aceptación | Suite anterior completa y pruebas nuevas en verde en local y en CI. Cada excepción de `excepciones.md` está en la lista de permitidos con su número, y quitar una entrada hace fallar la prueba. Ninguna prueba existente cambió salvo importaciones. Informe con lo que se destapó |
| Reversión | Borrar las pruebas nuevas |

### MOD-B · Dependencias modulares

Aprobada por el fundador el 2026-12-05 sobre el commit `cd6e881`
(GitHub Actions 47550359166 en verde, 18m04s). Resultado en
`informe-mod-b.md`.

Al autorizarla, el fundador la limitó a las relaciones entre módulos y al
estado efectivo: «no se debe aprovechar esta etapa para realizar
refactorizaciones generales ni cambios ajenos a su alcance». Lo demás que
esta tabla listaba antes pasó a MOD-B2.

| | |
| --- | --- |
| Archivos | `platform/billing` (`contract.ts`, `registry.ts`, `modules.ts`, `provisioning.ts`, `overview.ts`); `platform/entitlements` (`entitlements.ts`, `module-relations.ts`); `platform/jobs/rounds.ts`; `platform/api` (`keys.ts`, `capabilities.ts`) y su pantalla; los cuatro `contract.ts`; `src/modules/registry/index.ts`; `src/instrumentation.ts`; `scripts/worker.mts`, `scripts/load-test.mts`; «Mi plan» |
| Cambios | `integratesWith` y `conflictsWith` en el contrato, validados por el registro; activar y asignar plan rechazan incompatibles; estado efectivo (D-01, E-50); rondas con dependencias; una llave de la API no recibe capacidades de módulos no contratados (D-02). Sin módulos, tablas, permisos ni migraciones nuevos. Calidad sigue dependiendo de Producción hasta MOD-C1 |
| Depende de | MOD-D1 aprobado |
| Riesgos | El estado efectivo cambia el comportamiento de empresas con vigencias distintas entre un módulo y su dependencia. Toca permisos: revisor independiente |
| Pruebas | T2 (relaciones), T4 (vencimiento, renovación, cadena, dependencia nunca contratada, incompatibles, dos activaciones a la vez), T5 (dos empresas con vigencias distintas), T6 y T8 (permisos, servicios, API y rondas con la dependencia vencida), dos procesos reales, grafo objetivo de seis módulos con contratos de prueba, y comprobación por mutación |
| Aceptación | D-01 corregido y demostrado en activación, vencimiento, renovación y aislamiento. D-02 corregido o documentado. Las cuatro combinaciones de hoy se comportan igual que antes salvo el estado efectivo. Matriz de permisos y línea base sin cambios. Ninguna prueba eliminada ni debilitada. Suite completa en verde en local y en CI |
| Reversión | Revertir el código. No hay cambio de datos |

### D-03 · Alta simultánea de empresas

Etapa propia, separada de MOD-B2 y de MOD-C1 (fundador, 2026-12-05).
Diagnóstico en `diagnostico-d-03.md`. **El fundador aprobó la alternativa
A el 2026-12-05 (no la A+) y su resultado, en la sección 10 de ese
documento, el 2026-12-05. Etapa cerrada** (commit `5a0e281`).

| | |
| --- | --- |
| Archivos | `src/platform/tenancy/organizations.ts` (la transacción del alta se abre con `LOCKING_TRANSACTION`), la prueba nueva `tests/platform/organization-creation-concurrency.int.test.ts` y las dos pruebas de modularidad que recuperan la creación simultánea. Sin esquema, migraciones ni disparadores |
| Cambios | Que crear varias empresas a la vez no termine en un interbloqueo, sin reintentos que lo tapen |
| Depende de | MOD-B aprobada |
| Riesgos | Cambia el aislamiento de la transacción del alta de una empresa |
| Pruebas | Prueba de concurrencia reproducible contra MySQL real (2, 4, 8 y 16 altas a la vez), que falla con el código de hoy; pruebas existentes del alta sin tocar; la creación simultánea vuelve a las dos pruebas de modularidad |
| Aceptación | Ninguna alta falla por interbloqueo; ninguna empresa ni ubicación queda a medias; el comportamiento de las ubicaciones no cambia; aislamiento entre empresas intacto; ninguna prueba eliminada ni debilitada; suite completa y CI en verde |
| Reversión | Revertir el código. No hay cambio de datos |

### MOD-B2 · Aportaciones al núcleo (sin abrir)

Lo que la versión anterior de esta tabla ponía en MOD-B y quedó fuera de
su autorización. No se empieza sin aprobación; puede hacerse antes o
después de MOD-C1.

| | |
| --- | --- |
| Archivos | `platform/billing` (contrato, registro y guard a un área propia); `platform/settings`; `platform/locations/facilities.ts`, `platform/catalog/products.ts`, `platform/billing/company-insights.ts`, `platform/authorization/catalog.ts`, `platform/files/purposes.ts`, `platform/api/capabilities.ts`, `components/app-shell/nav.ts`; `production/orders.ts` |
| Cambios | Segunda llave (función que exige módulo; **la parte limitada que necesita MOD-C1 se adelantó a MOD-C1 por D-1, 2026-12-05: comprobación explícita, uso en puntos de creación, ajuste efectivo y volver al valor por omisión; ver ADR 0110**). Queda para MOD-B2, anotado al revisar el ADR 0110: comprobar el módulo dentro de la transacción en todo módulo y no solo en Almacén avanzado, y pasar esa comprobación a lectura con candado compartido del derecho si quitar un módulo llega a decidir según el trabajo abierto (ADR 0110, 3.6); aportaciones al núcleo (E-01 a E-18, incluida la declaración de capacidades de la API por módulo); un solo dueño de permiso (E-51); ciclo del núcleo (E-20); escrituras cruzadas de Producción (E-30) |
| Depende de | MOD-B |
| Riesgos | Toca permisos y, en E-30, existencias: revisor independiente |
| Pruebas | T1 con menos excepciones; T9; `lock-order` |
| Aceptación | T1 sin las excepciones de las secciones 1 y 2 de `excepciones.md` marcadas «B2». El ciclo del núcleo baja a lo permanente. Matriz de permisos sin cambios. `reconcileStock` y `reconcileValue` vacíos |
| Reversión | Revertir el código. No hay cambio de datos |

### MOD-C1 · Separación comercial

Implementada el 2026-12-07 y cerrada el 2026-12-10 (cierre formal
autorizado por el fundador; commit de referencia `1d476f4`). Lo hecho y sus desvíos, en la
sección 14 del ADR 0110. La migración de derechos es el script
`npm run mod-c1:derechos` (solo muestra; escribe con `--aplicar`) y **no se
ejecutó** sobre datos de empresas. La actualización de los términos queda
para una revisión comercial y legal posterior (D-5b).

| | |
| --- | --- |
| Archivos | Contratos `warehouse` y `analytics`; `quality/contract.ts`; ajustes y puntos de creación de lo avanzado; matriz, catálogo y manuales; área de producción de sistema (`platform/locations`, `production`); guía inicial; menú, sitio y calculadora de precios (los términos no cambian: D-5b, 2026-12-05); una migración de expansión |
| Cambios | Los dos módulos existen y se contratan aparte. Calidad depende solo de Inventario (E-52). Producción opera sin Almacén avanzado (E-54). Ubicaciones de sistema sin nivel (E-55). La migración inserta derechos según la regla aprobada |
| Depende de | MOD-B y D-03 cerrada. Antes de implementar: revisar `consulta-empresas.md`; ejecutar la consulta de solo lectura en el entorno que corresponda antes de desplegar cambios que alteren derechos efectivos; analizar qué empresas podrían quedar con módulos en solo lectura y presentar el resultado sin nombres, correos ni datos innecesarios de clientes; confirmar la estrategia de migración y los derechos que conserva cada empresa (`migracion.md`). No se asignan módulos nuevos automáticamente ni se cambian condiciones comerciales sin aprobación. Las integraciones de Almacén avanzado necesitan la segunda llave: el fundador la adelantó a MOD-C1 (D-1, 2026-12-05). Plan en `plan-mod-c1.md`; diseño en el ADR 0110; decisiones pendientes D-9, D-10 (consultas corridas el 2026-12-06: una empresa sin uso, segunda consulta vacía; propuestas «no aplica» y confirmar la regla) y D-13 (D-5b resuelta el 2026-12-05: los términos no cambian en MOD-C1 y su actualización queda para una revisión comercial y legal posterior, cuando se definan los módulos y sus precios) |
| Riesgos | Una empresa pierde una función; permisos renombrados; trabajo avanzado a medias al quitar el módulo |
| Pruebas | T3 y T6 con seis módulos; T9; pruebas de migración con datos de la forma que mostró la consulta |
| Aceptación | Los ocho recorridos completos y el barrido de las 32 combinaciones en verde. Ninguna empresa existente pierde una función: antes y después, mismas filas y mismas operaciones disponibles. Una empresa con Inventario solo no ve ni alcanza nada avanzado ni indicadores. Una con Inventario + Producción produce de principio a fin. Una con Inventario + Compras + Calidad inspecciona lo recibido. Matriz aprobada actualizada |
| Reversión | `volver`; los derechos nuevos quedan y el código anterior los ignora (probado en D1) |

### MOD-C2 · Separación física

| | |
| --- | --- |
| Archivos | Los de `clasificacion-de-archivos.md` marcados «se mueve» o «se parte»: hojas a `src/modules/warehouse`, motor a `src/modules/analytics`, `platform/catalog` a Inventario, `platform/locations` partido, `platform/contacts` a Compras, verificación básica a Inventario, integraciones a su carpeta, interfaz de Inventario en dos entradas |
| Cambios | Solo de lugar y de dueño. Ninguna función cambia lo que hace. La verificación sigue la frontera de `responsabilidades.md`, sección 3 |
| Depende de | MOD-C1 |
| Riesgos | Muchas importaciones. Mueve archivos que escriben existencias: revisor independiente. Inventario absorbe Calidad |
| Pruebas | T1 con solo las excepciones permanentes; `lock-order`; toda la suite |
| Aceptación | Un commit por movimiento, con diff solo de rutas e importaciones. T1 queda con las excepciones P-1 a P-8 y ninguna más. La prueba de frontera Inventario–Calidad en verde. Verificaciones anteriores al cambio se leen igual y las abiertas se deciden igual. `src/app` no puede importar el motor interno de Inventario |
| Reversión | Revertir commit por commit |

### MOD-D2 · Validación final

| | |
| --- | --- |
| Archivos | `tests/`, `scripts/verify-*.mjs`, manuales y documentación de arquitectura |
| Cambios | T6 a T11 completas; matriz de las 32 combinaciones; `agregar-un-modulo.md` y los documentos de módulo al día |
| Depende de | MOD-C2 |
| Riesgos | — |
| Aceptación | Todo en verde en local y en CI. Agregar un módulo de prueba no toca el núcleo. Informe final con lo que queda como excepción permanente |
| Reversión | — |

## 3. Qué significa «terminado» para toda la reorganización

1. Una empresa solo ve y solo puede usar lo que contrató, en pantallas,
   acciones, API, trabajos y rondas, en las 32 combinaciones.
2. Ninguna combinación tiene una función rota ni un enlace a algo no
   contratado.
3. Ningún módulo opcional depende de otro opcional.
4. El núcleo no lee tablas de módulos ni los nombra.
5. Agregar un módulo no modifica el núcleo.
6. Quitar un módulo no pierde ni cancela nada, y reactivarlo lo devuelve
   todo.
7. Saldos y valor cuadran en cada combinación y tras cada cambio de
   módulos.
8. Ninguna empresa existente perdió una función ni un dato.
9. Hay un solo código y un solo esquema para todos los clientes.
