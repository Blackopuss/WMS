# Informe de MOD-B · Dependencias modulares

2026-12-05 · Rama `Reacomodo` · ADR 0109 · **Aprobada por el fundador el
2026-12-05** sobre el commit `cd6e881`, con GitHub Actions 47550359166 en
verde (18m04s).

MOD-B hace que el estado de cada módulo dependa de sus propias condiciones
comerciales **y** de que sus dependencias declaradas estén vigentes, y
agrega al contrato las relaciones opcionales y las incompatibilidades. No
cambia esquema, permisos, precios, planes ni derechos de ninguna empresa.
MOD-B2, MOD-C1, MOD-C2 y MOD-D2 no se empezaron.

## 1. Alcance

Lo autorizado (fundador, 2026-12-05): relaciones entre módulos, estado
efectivo (D-01 como prioridad), permisos y capacidades que lo respeten,
comportamiento entre procesos, análisis de D-02 y pruebas. Sin
refactorizaciones generales.

Dos decisiones de alcance tomadas del lado conservador. Al aprobar MOD-B
el fundador confirmó la primera: el contrato real de Calidad sigue
dependiendo de Producción durante MOD-B y la separación se hace en MOD-C1,
donde se verificarán las combinaciones nuevas, las integraciones y las
condiciones comerciales; la prueba del grafo de seis módulos **no
sustituye** el cambio del contrato real.

1. **El contrato real de Calidad sigue dependiendo de Producción.**
   `etapas.md` pone en MOD-C1 el cambio a «depende solo de Inventario»
   (E-52) y la creación de Almacén avanzado y Analítica, porque cambian lo
   que se puede contratar, el sitio y los términos, y la autorización de
   MOD-B prohíbe tocar condiciones comerciales y empezar MOD-C1. En MOD-B
   quedó el mecanismo completo; el grafo aprobado de seis módulos (con
   Calidad sobre Inventario) se demostró con contratos de prueba contra
   MySQL real.
2. **Lo demás que `etapas.md` listaba en MOD-B pasó a MOD-B2**, sin abrir:
   aportaciones al núcleo (E-01 a E-18), un solo dueño de permiso (E-51),
   ciclo del núcleo (E-20), escrituras cruzadas de Producción (E-30) y la
   segunda llave. Son refactorizaciones generales.

## 2. Archivos modificados y por qué

### Código de la aplicación

| Archivo | Cambio | Por qué |
| --- | --- | --- |
| `src/platform/entitlements/module-relations.ts` (nuevo) | Grafo de dependencias declarado por proceso y la regla pura `effectiveModuleStates` | El núcleo necesita las dependencias sin importar módulos |
| `src/platform/entitlements/entitlements.ts`, `index.ts` | `effective` aplica la regla; `Entitlements.waitingFor` y `grantedModules` (derechos propios vigentes, sin mirar dependencias) | D-01: un solo lugar convierte filas en estados; ahí va la corrección |
| `src/platform/billing/contract.ts` | `integratesWith` y `conflictsWith`, opcionales y validados | Tipos de relación del ADR 0109 |
| `src/platform/billing/registry.ts` | Validación de las dos relaciones; `integrationsOf`, `conflictsOf` | Una relación mal declarada detiene el arranque |
| `src/platform/billing/modules.ts`, `provisioning.ts` | Rechazan activar o asignar módulos incompatibles. El aviso de trabajo abierto de `provisioning.ts` usa los derechos propios vigentes | `conflictsWith` debe impedir, no solo declararse; un módulo que espera a su dependencia sigue contratado |
| `src/platform/billing/companies.ts` | La ficha de la consola lista los módulos con derecho propio vigente | Que guardar el plan tal cual no termine en silencio el derecho de un módulo que espera (hallazgo del revisor) |
| `src/platform/billing/overview.ts`, `src/app/(app)/configuracion/plan/page.tsx` | «Mi plan» dice de qué módulo espera el que quedó en solo lectura | Que el cliente entienda el estado; la protección está en el servidor |
| `src/platform/jobs/rounds.ts` | `organizationsWithModule` exige las dependencias vigentes | Las rondas del worker no deben trabajar un módulo bloqueado |
| `src/platform/api/capabilities.ts`, `keys.ts`, `index.ts`, `src/app/(app)/configuracion/api/page.tsx` | Una llave no recibe ni se le ofrece una capacidad de módulos no contratados | D-02 |
| `src/modules/registry/index.ts` | Declara el grafo al cargarse | Única fuente de las dependencias |
| `src/modules/{inventory,purchasing,production,quality}/contract.ts` | `integratesWith` de `dependencias.md` 2.2 | Relaciones reales entre los cuatro módulos de hoy |
| `src/instrumentation.ts` | `register()` carga el registro al arrancar el servidor | Que el grafo exista antes de la primera petición |
| `scripts/worker.mts`, `scripts/load-test.mts`, `scripts/seed-sample.mts` | Cargan el registro antes de usar un módulo | Mismo motivo, fuera de Next |

### Pruebas

| Archivo | Qué |
| --- | --- |
| `tests/modularity/dependencies.int.test.ts` (nuevo) | Escenarios reales: vencimiento, renovación, cadena, dependencia nunca contratada, dos empresas, grafo de seis módulos, incompatibles |
| `tests/modularity/processes.int.test.ts`, `entitlement-probe.mts` (nuevos) | Dos procesos reales |
| `src/platform/entitlements/module-relations.test.ts` (nuevo) | La regla pura, incluidas todas las combinaciones de una cadena |
| `src/platform/billing/relations.int.test.ts` (nuevo) | Validación de integraciones e incompatibilidades |
| `tests/modularity/lifecycle.int.test.ts` | La prueba de D-01 deja de ser falla esperada; misma comprobación |
| `tests/modularity/api.int.test.ts` | D-02: exige el rechazo; el 404 se conserva para llaves anteriores a la regla |
| `tests/modularity/architecture.int.test.ts`, `exceptions.ts` | Regla nueva: tocar tablas de otro módulo exige una relación declarada |
| `tests/modularity/contracts.int.test.ts` | Las relaciones declaradas son las documentadas y ninguna más |
| `tests/setup/module-graph.ts`, `installed-modules.ts` (nuevos), `vitest.config.mts` | Declaran el grafo en cada archivo de integración, en un `beforeAll` |
| `tests/platform/entitlements.int.test.ts`, `tests/platform/api.int.test.ts` | Tres pruebas existentes adaptadas (sección 11) |
| `tests/modularity/isolation.int.test.ts` | Crea sus dos empresas una tras otra (D-03, sección 11) |

### Documentación

`docs/adr/0109-arquitectura-modular.md`, y en
`docs/arquitectura/modularidad/`: `README.md`, `etapas.md`, `defectos.md`,
`excepciones.md`, `dependencias.md`, `consulta-empresas.md` y este
informe; `docs/arquitectura/modulos/entitlements.md` y `billing.md`,
`docs/arquitectura/agregar-un-modulo.md`, `docs/seguridad/REVISION_MOD.md`
y `ASVS.md`, `CHANGELOG.md`, `MEMORY.md` y `AGENTS.md`.

## 3. Cómo cambió el cálculo de derechos

Antes: cada fila de derecho de módulo se evaluaba sola. Vigente y con la
suscripción en uso, «activo»; vencida o con la suscripción detenida, «solo
lectura»; sin fila, «nada».

Ahora, sobre ese mismo resultado:

| Derecho propio | Dependencias (directas o no) | Estado |
| --- | --- | --- |
| Vigente | Todas vigentes | Activo |
| Vigente | Alguna vencida, detenida o nunca contratada | Solo lectura; `waitingFor` dice cuáles |
| Vencido o suscripción detenida | Cualquiera | Solo lectura (como antes) |
| Sin fila | Cualquiera | Nada (como antes) |
| Clave que el registro no conoce | — | Su estado propio (como antes) |

Dónde vive: en la única función que convierte filas en estados
(`effective`), usada por `getEntitlements`, `getFreshEntitlements` y
`readModuleStates`. De ahí leen el guard de módulo
(`assertModulePermission`, `requireModulePermission`, `getModuleAccess`),
los roles ligados a un módulo (`Subject.modules`), los ajustes, las
aprobaciones, la búsqueda, las automatizaciones, los avisos y su correo,
los procesos y la API. No es un indicador de pantalla: el servicio que
escribe responde `module_read_only` y la lectura sigue permitida.

De dónde salen las dependencias: del registro de módulos, que las declara
al cargarse. **Un proceso que evalúa derechos sin el grafo declarado falla
con `ModuleDependenciesNotDeclaredError`**; no calcula como si no hubiera
dependencias. Comprobado en el servidor compilado (`next start`, llamada
real a `/api/v1` con una llave: 200), en el worker y con un proceso de
prueba que no carga el registro (rechaza).

La consola interna sigue tratando como contratado un módulo que espera a
su dependencia (`grantedModules`): lo precarga en el formulario de plan y
avisa de su trabajo abierto antes de quitarlo.

Lo que no cambió: qué se valida al activar, quitar o asignar un plan
(sigue siendo el derecho propio de cada módulo, bajo el candado de la
empresa); los límites; el efecto de la suscripción; la caché de 15 s.

## 4. Dependencias vencidas y renovadas

- **Vencimiento por fecha:** se evalúa en cada lectura con las fechas
  guardadas. El módulo dependiente deja de operar en ese instante en todos
  los procesos, sin invalidar nada. Probado con dos procesos reales y la
  caché caliente en los dos.
- **Qué deja de hacerse:** toda escritura del módulo dependiente
  (`module_read_only`), los permisos de escritura de sus roles ligados y
  sus rondas. **Qué sigue:** consultar y exportar. **Los datos:** las
  mismas filas antes y después (comprobado contando).
- **Renovación:** al renovar la dependencia el dependiente vuelve a
  operar sin tocar su derecho (la fila de Calidad queda idéntica antes y
  después de renovar Producción).
- **Cambio hecho a mano en otro proceso** (quitar un módulo, registrar un
  pago): tarda hasta 15 s en verse (E-58). No se cambió; se comprobó y se
  documentó. El proceso que hace el cambio lo ve de inmediato.

## 5. D-01

Corregido. Evidencia:

1. La prueba que MOD-D1 dejó como falla esperada se corrió sin tocarla
   después de la corrección y **rompió la corrida** («Error: Expect test to
   fail»): la marca era estricta. Después se le quitó la marca, con la
   misma comprobación.
2. Escenarios en `dependencies.int.test.ts`, contra MySQL real y con los
   servicios reales (sección 7).
3. Mutación: al quitar el cálculo fallan 8 pruebas de 3 archivos.

## 6. D-02

Corregido en MOD-B en lo que toca a derechos; sigue en `defectos.md` con
su estado y evidencia.

- Por qué en esta etapa: es la misma capa (derechos efectivos frente a lo
  que se concede) y el cambio es chico y sin riesgo de datos.
- Regla: una capacidad se da solo si la empresa tiene alguno de los
  módulos de sus permisos. «Ver costos» toca Inventario y Compras y se
  sigue dando con uno solo, para no quitar nada a quien tiene solo
  Inventario. Un módulo en solo lectura conserva sus capacidades.
- Lo que no entra: que cada módulo declare sus capacidades (E-13). Va en
  MOD-B2.
- Llaves creadas antes de la regla: siguen respondiendo 404 en las rutas
  de un módulo no contratado (probado).

## 7. Pruebas nuevas y resultados

| Escenario | Prueba | Qué comprueba |
| --- | --- | --- |
| Activación | `lifecycle`, `dependencies` | No se activa sin su dependencia; con todo vigente Calidad opera completa |
| Vencimiento de la dependencia directa | `dependencies` | Estado, `waitingFor`, servicio de escritura rechazado, lectura permitida, permisos del Inspector y del titular (los 7 permisos de Calidad), rondas, «Mi plan», mismas filas, Inventario sigue operando y cuadra |
| Renovación | `dependencies` | Calidad vuelve sin tocar su derecho; servicio, permisos y rondas otra vez |
| Vencimiento de la base | `dependencies` | Compras, Producción y Calidad en solo lectura; cuatro servicios de escritura rechazados; lecturas y la API responden; al renovar se recibe la orden pendiente |
| Dependencia nunca contratada | `dependencies` | El derecho no opera |
| Dos empresas con vigencias distintas, a la vez | `dependencies` | Una en solo lectura y la otra operando; una persona en las dos |
| Grafo aprobado de seis módulos | `dependencies` | El registro lo acepta; 32 combinaciones; Calidad opera sin Producción; todo sigue a Inventario |
| Incompatibles | `dependencies`, `relations` | Activar y asignar plan se rechazan; dos activaciones a la vez dejan una |
| Dos procesos | `processes` | Vencimiento sin invalidar; retraso de un cambio a mano acotado por la caché; sin registro se rechaza |
| Regla pura | `module-relations` | Todos los subconjuntos de una cadena |
| Relaciones del contrato | `relations`, `contracts` | Casos de validación, incluidos un módulo cuyas dependencias son incompatibles entre sí y una integración entre módulos que nunca pueden coexistir; lo declarado es lo documentado |
| Consola | `dependencies` | Con Producción vencida la ficha sigue listando Calidad; guardar tal cual pide Producción; quitar Calidad avisa de su trabajo abierto; su derecho no cambia |
| Procesos fuera de la web | `architecture` | Todo script que usa un módulo carga antes el registro; el servidor lo carga al arrancar |
| API | `api` | D-02 |
| Arquitectura | `architecture` | Tocar tablas de otro módulo exige relación declarada; quedan E-41 y E-42 |

Comprobación por mutación (se quitó cada protección y se restauró):

| Protección quitada | Pruebas que fallaron |
| --- | --- |
| Estado efectivo | 8 |
| Dependencias en las rondas | 4 |
| Filtro de capacidades de la API | 2 |
| Incompatibles al activar | 2 |
| Incompatibles al asignar plan | 1 |

Resultados: ver la sección 8.

## 8. Suite completa y CI

### Local

| Comprobación | Resultado |
| --- | --- |
| Suite completa (`npm test`), MySQL 9.4 real | **310 archivos, 3,912 pruebas, todas pasan**, 29m24s |
| Antes de MOD-B (MOD-D1) | 306 archivos, 3,854 pasan y 1 falla esperada (D-01), 24m48s |
| Diferencia | 4 archivos y 57 pruebas más; la falla esperada pasó a prueba normal; ninguna prueba menos |
| `typecheck`, `lint`, `lint:boundaries`, `format:check` | Pasan (las 2 advertencias de lint ya existían) |
| `npm run build` | Pasa |
| App compilada (`next start`) | `/api/v1/products` y `/api/v1/purchase-orders` con una llave real: 200. Sin errores de grafo en el registro del servidor |
| Worker | Arranca y se detiene limpio |
| `npm run db:seed` y `db:seed:ejemplo` | Completos contra una base desechable |
| Línea base de modularidad | Sin diferencias |

La primera corrida completa de MOD-B tuvo seis fallas, todas explicadas
y corregidas antes de esta: una del propio cambio (el contrato congelado
devolvía dos campos vacíos que una prueba existente no esperaba; se
corrigió el código, no la prueba), tres pruebas existentes cuyo punto de
partida ya no es válido (sección 11) y dos por D-03. Antes, un primer
intento de declarar el grafo en la preparación de las pruebas dejaba sin
efecto los sustitutos (`vi.mock`) de otras pruebas; se cambió a un
`beforeAll`.

Sobre el tiempo: la corrida local tardó 4m36s más que en MOD-D1. Se midió
la preparación nueva de las pruebas en 25 archivos, con y sin ella: 228 s
y 238 s, sin diferencia. Las pruebas nuevas suman cerca de un minuto. El
resto es de la máquina de esta sesión, que hoy corre más lenta (la misma
suite sin cambios tardó lo mismo con y sin otra carga).

### CI

Corrida 47550359166 sobre el commit `cd6e881` de `Reacomodo`, lanzada a
mano (CI solo corre solo en `pruebas`): **en verde**, 18m04s de principio a
fin (17:52:34 a 18:10:38 UTC), con el mismo flujo y el mismo límite de 30
minutos, sin ningún cambio. La de MOD-D1 había tardado 25m28s: la
diferencia es de la máquina que GitHub asignó, no de la suite, que creció
cerca de un minuto.

### Propuesta sobre el tiempo de CI (no aplicada)

El límite del trabajo de CI es de 30 minutos y MOD-D1 tardó 25m28s. MOD-B
agrega cerca de un minuto. No se cambió nada del flujo de CI. Opciones,
para decisión del fundador:

| Opción | Ventaja | Riesgo o costo |
| --- | --- | --- |
| A. Subir `timeout-minutes` de 30 a 40 | Un renglón; nada más cambia | No reduce la espera; el margen se vuelve a acabar al crecer la suite |
| B. Partir las pruebas de integración en dos trabajos en paralelo (`vitest --shard=1/2` y `2/2`), cada uno con su MySQL | La espera baja a cerca de la mitad; la cobertura es la misma (cada archivo corre una vez) | Dos servicios de MySQL y dos instalaciones por corrida (más minutos de máquina en total); un archivo que dependa de otro por orden fallaría, y hoy no debería haber ninguno |
| C. No cambiar nada | Sin riesgo | Una corrida lenta de GitHub puede cancelarse por tiempo sin que haya una prueba fallida |

Recomendación: B, y A como medida inmediata si una corrida se cancela por
tiempo antes de decidir.

## 9. Excepciones arquitectónicas

| | |
| --- | --- |
| Resueltas | E-50 (estado efectivo). E-40, en su mitad de declaración |
| Sin cambio, pasan a MOD-B2 | E-01 a E-18, E-20 a E-23, E-30, E-51 (15 filas marcadas «B2») |
| Sin cambio, de MOD-C1 y MOD-C2 | E-31 a E-34, E-41 a E-46, E-52 a E-56 |
| Permanente y documentada | E-58 (15 s entre procesos), P-1 a P-8 |
| Ampliada | E-51: `capabilityIsContracted` usa la misma regla de prefijo que el guard |

La lista de excepciones de tablas no cambió: declarar una integración no
autoriza a leer tablas del otro módulo. La línea base (exportaciones,
rutas, permisos, permisos por rol, tablas y servicios protegidos) no tuvo
diferencias.

## 10. Riesgos que quedan

| Riesgo | Tratamiento |
| --- | --- |
| Una empresa con un módulo vigente cuya dependencia venció o vence antes lo verá en solo lectura | Es la corrección pedida. Segunda consulta de solo lectura en `consulta-empresas.md`, para ejecutarla antes de desplegar |
| Un cambio hecho a mano tarda hasta 15 s en otro proceso (E-58) | Documentado y probado. Cerrarlo exige un canal entre procesos; decisión aparte |
| Un proceso nuevo que no cargue el registro falla al evaluar derechos | Es el comportamiento buscado; regla escrita en `AGENTS.md` |
| Crear varias empresas en el mismo instante puede terminar un alta con un interbloqueo (D-03) | Anterior a la reorganización y fuera del alcance de MOD-B: registrado, sin corregir. Propuesto como paso propio |
| El servidor carga el registro al arrancar en una capa aparte de la de las rutas | Medido en la app compilada: 536 MB sin esa carga y 549 MB con ella en promedio de dos arranques cada una, con ±40 MB de variación entre arranques; no es medible. No se midió con recarga en caliente (`next dev`), donde funciona |
| La ronda de automatizaciones trata como quitado un módulo que espera a su dependencia (MOD-S09) | Sin efecto con el catálogo de hoy; a revisar en MOD-C1 |
| Calidad sigue atada a Producción | Hasta MOD-C1 |
| Tiempo de CI | Ver la sección 8 |

### Revisión independiente

Un revisor independiente leyó y ejecutó el cambio (una vuelta, 2026-12-05).
No encontró huecos de seguridad ni de aislamiento. Su veredicto fue «no
unir todavía» por dos hallazgos mayores, ya corregidos:

| Hallazgo | Qué se hizo |
| --- | --- |
| Mayor: tres pruebas existentes fallaban (partían de un módulo sin su dependencia o de una llave con una capacidad no contratada) | Adaptadas sin quitar comprobaciones (sección 11) |
| Mayor: `npm run db:seed:ejemplo` dejaba de arrancar porque cargaba el registro al final | Lo carga antes de usar un módulo; se corrió completo contra una base desechable; prueba de arquitectura nueva para los scripts |
| Menor: guardar el plan desde la consola podía terminar en silencio el derecho de un módulo que espera | `grantedModules` en la ficha y en el aviso de trabajo abierto; prueba |
| Menor: el cálculo suponía que el grafo declarado ya era transitivo | El cierre se calcula al declararlo; prueba |
| Menor: el registro aceptaba un módulo cuyas dependencias son incompatibles entre sí | Rechazado al arrancar; prueba |
| Menor: la prueba de dos procesos arrancaba la sonda con un ejecutable que no existe en Windows | Arranca con `node` y el programa de `tsx` |
| Notas: textos («an conflict», plural en «Mi plan»), una comprobación poco precisa, documentación desfasada, revisión de seguridad sin actualizar | Corregidos |

Lo que el revisor no pudo comprobar y sigue sin comprobarse: Windows, la
recarga en caliente con la doble carga, varias instancias del servidor a
la vez y las pantallas en navegador («Mi plan», «API y webhooks», la
consola).

## 11. Confirmaciones

- **Ninguna prueba se eliminó ni se debilitó.** Las que cambiaron, y por
  qué:
  - `tests/modularity/lifecycle.int.test.ts` (MOD-D1): la prueba de D-01
    dejó de ser falla esperada, con la misma comprobación.
  - `tests/modularity/api.int.test.ts` (MOD-D1): registraba D-02 como
    comportamiento vigente; ahora exige el rechazo y conserva la
    comprobación del 404 con una llave anterior a la regla.
  - `tests/platform/api.int.test.ts` (anterior): creaba una llave con una
    capacidad de Compras en una empresa sin Compras. Ahora comprueba que
    eso se rechaza y, con una llave anterior a la regla, el mismo 404 de
    antes. Ninguna comprobación salió.
  - `tests/platform/entitlements.int.test.ts` (anterior): dos pruebas de
    la caché concedían solo Compras, sin Inventario, que es justo el
    estado que D-01 deja de aceptar. Ahora conceden también Inventario;
    lo que comprueban de la caché es idéntico.
  - `tests/modularity/isolation.int.test.ts` (MOD-D1): creaba sus dos
    empresas a la vez y tropezó con D-03, un defecto ajeno a MOD-B. Ahora
    las crea una tras otra; lo que comprueba (que las dos operan a la vez
    sin alcanzarse) no cambió. D-03 quedó registrado y abierto, no
    oculto. A `architecture.int.test.ts` y
  `contracts.int.test.ts` solo se les agregaron pruebas. Ninguna otra
  prueba existente se modificó.
- **No se tocaron** esquema, migraciones, permisos, matriz de roles,
  precios, planes, derechos de empresas, datos de clientes ni condiciones
  de suscripción.
- **No se empezaron** MOD-B2, MOD-C1, MOD-C2 ni MOD-D2.
