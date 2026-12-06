# D-03 · Alta simultánea de empresas: diagnóstico

2026-12-05 · Rama `Reacomodo` · Etapa propia, separada de MOD-B2 y MOD-C1.

**Estado: cerrado. El fundador aprobó la alternativa A el 2026-12-05 (no
la A+) y el resultado, en la sección 10, el 2026-12-05. Las secciones 1 a 9 son el diagnóstico tal como se
entregó, con una corrección señalada en la sección 5.**

## 1. Resumen

Cuando dos o más empresas se crean en el mismo instante, una o varias
altas terminan con «Transaction failed due to a write conflict or a
deadlock». El alta que falla se revierte entera: no queda empresa,
almacén, niveles, «General» ni bitácora a medias (comprobado: 0 empresas
incompletas en 328 altas simultáneas).

La causa es una sola y está aislada:

1. `createOrganization` abre su transacción con el nivel de aislamiento
   por omisión de MySQL, REPEATABLE READ.
2. Al insertar «General», el disparador `location_tree_insert` comprueba
   que no haya otra ubicación raíz con ese nombre leyendo la tabla
   `location`.
3. En REPEATABLE READ esa lectura, como no encuentra nada, deja un candado
   compartido sobre el **hueco al final del índice** `(organizationId, id)`.
   Los identificadores son UUIDv7, crecen con el tiempo, así que todas las
   empresas nuevas caen en ese mismo hueco.
4. Dos transacciones pueden tener ese candado a la vez (son compatibles),
   pero para insertar su fila cada una necesita que la otra lo suelte. Se
   esperan en círculo y MySQL mata a una.

No es un problema de orden de candados entre filas de negocio ni de la
fila de la empresa: las dos altas no comparten ninguna fila. Comparten un
hueco de un índice.

## 2. Qué hace el alta, paso por paso

Leído de `src/platform/tenancy/organizations.ts` y
`src/platform/locations/bootstrap.ts`, y de los disparadores de la base.

| # | Sentencia | Candado que toma |
| --- | --- | --- |
| 1 | `SELECT … FROM user WHERE id = ? FOR UPDATE` | Exclusivo sobre la fila de la persona (impide dos altas de la misma cuenta) |
| 2 | `membership.count` de la persona | Ninguno (lectura normal) |
| 3 | `INSERT organization` y su `membership` | Sus filas nuevas |
| 4 | `SELECT … FROM organization WHERE id = ? FOR UPDATE` (`ensureDefaultLocation`) | Exclusivo sobre su propia empresa, recién creada |
| 5 | `facility.findFirst` | Ninguno |
| 6 | `INSERT facility` («Principal») | Su fila nueva |
| 7 | `INSERT location_level` (tres niveles) | Sus filas nuevas |
| 8 | `location.upsert` de «General»: una lectura normal y después `INSERT location` | El `INSERT` dispara `location_tree_insert`, que lee `location` con `organizationId`, `facilityId`, `parentId IS NULL` y `name`. **Aquí nace el candado compartido sobre el hueco**; después la inserción pide permiso para insertar en ese mismo hueco |
| 9 | `INSERT audit_event` y `COMMIT` | — |

Los otros dos disparadores de `INSERT` en `location` no intervienen:
`location_transit_insert` solo lee cuando hay ubicación padre y
`location_archived_facility_insert` lee la fila del almacén propio.
Las tablas `organization`, `membership`, `facility`, `location_level` y
`audit_event` no tienen disparadores que lean al insertar.

## 3. Evidencia

Todo se ejecutó contra MySQL 9.4 real, en bases desechables que ya se
borraron, con el servicio real `createOrganization` y cuentas nuevas.

| Comprobación | Resultado |
| --- | --- |
| Dónde falla | 59 de 59 fallas de una corrida y 64 de 64 de otra ocurren en `tx.location.upsert()`. Ninguna en otra sentencia |
| Registro de interbloqueos de MySQL (`innodb_print_all_deadlocks`) | Cada transacción implicada está en `INSERT INTO location … 'General'`, **tiene** `lock mode S` sobre `supremum` del índice `location_organizationId_id_key` y **espera** `lock_mode X insert intention` sobre ese mismo registro |
| Plan de la lectura del disparador (`EXPLAIN`) | Usa el índice `location_organizationId_id_key`, el mismo del registro |
| La misma lectura, a mano, en REPEATABLE READ | Deja en `performance_schema.data_locks` un candado `S` sobre `supremum pseudo-record` de ese índice |
| La misma lectura, a mano, en READ COMMITTED | No deja ningún candado de fila |
| Control: flujo real tal como está | 64 fallas en 196 altas |
| Los mismos pasos, con el mismo `ensureDefaultLocation` y el disparador puesto, en READ COMMITTED | **0 fallas en 196 altas**, todas completas |
| El flujo real en REPEATABLE READ, quitando solo `location_tree_insert` en la base desechable | **0 fallas en 196 altas** |
| Integridad tras las fallas | Empresas en la base = altas que respondieron bien. 0 incompletas (cada una con un almacén principal, tres niveles, un «General», una membresía y su línea de bitácora) |

Fallas por tamaño de la ronda (altas que fallan / altas; rondas con
alguna falla / rondas):

| A la vez | Corrida 1 | Corrida 2 |
| --- | --- | --- |
| 2 | 10 de 60; 10 de 30 rondas | 6 de 60; 6 de 30 rondas |
| 4 | 12 de 40; 10 de 10 | 19 de 40; 10 de 10 |
| 8 | 19 de 48; 6 de 6 | 19 de 48; 6 de 6 |
| 16 | 18 de 48; 3 de 3 | 20 de 48; 3 de 3 |

La primera medición, la del informe de MOD-B, dio 0 de 20 con dos a la
vez. No era cierto que con dos no pasara: en aquella medición las cuentas
se creaban a la vez justo antes de cada ronda y eso desalineaba las dos
altas. Con las cuentas ya creadas, **con dos altas a la vez falla entre
una de cada cinco y una de cada tres rondas**.

## 4. Por qué crece con cuatro y con ocho

El candado compartido del paso 8 dura hasta el `COMMIT`. Hay interbloqueo
solo si dos transacciones lo toman antes de que cualquiera de las dos
inserte su fila; esa ventana es corta (la lectura del disparador y la
inserción son la misma sentencia).

- Con dos altas hace falta que las dos lleguen al paso 8 casi a la vez.
  Pasa a menudo porque las dos recorren los mismos pasos al mismo ritmo.
- Con N altas basta con que **dos cualesquiera** coincidan, y las parejas
  posibles crecen como N². Con cuatro ya hay seis parejas; con ocho, 28.
- Además, cada transacción que llega mientras otras esperan toma también
  el candado compartido y entra al círculo. Para que una avance, las demás
  que lo tienen deben terminar o morir; por eso con ocho o dieciséis falla
  cerca del 40 % de las altas y no una sola.

## 5. Alcance

| Quién crea empresas | Aislamiento | ¿Le pasa? |
| --- | --- | --- |
| `createOrganization` (alta de una empresa desde la app) | REPEATABLE READ | **Sí.** Es el caso del defecto |
| `createDemoCompany` (consola interna) | READ COMMITTED (`LOCKING_TRANSACTION`) | No debería: son los mismos pasos del experimento que dio 0 fallas. No se midió el servicio mismo |
| `scripts/seed-dev.mts`, `test-company.mts`, `load-test.mts` | REPEATABLE READ | Solo si se corrieran varios a la vez; son herramientas de un solo uso |
| `tests/setup/organization.ts` (`createTestOrganization`) | REPEATABLE READ | Sí, si una prueba crea varias a la vez |

Otras operaciones que insertan una ubicación raíz («Preparación»,
tránsito, una zona, «General» de un almacén nuevo) corren en READ
COMMITTED y con sus almacenes bloqueados, y su hueco es el de su propia
empresa, no el del final del índice. No se encontró evidencia de que
compartan este defecto; no se midieron una por una.

Efecto en las pruebas: `tests/modularity/isolation.int.test.ts` y
`dependencies.int.test.ts` creaban dos empresas a la vez y podían fallar
de vez en cuando sin que nada estuviera mal en lo que comprueban. En
MOD-B pasaron a crear sus empresas una tras otra; **la corrección de D-03
debe devolverles la creación simultánea**.

Corrección a este diagnóstico (2026-12-05, al aplicar la alternativa A):
la versión entregada decía que
`tests/platform/organization-context.int.test.ts` ya creaba tres empresas
a la vez. No es cierto: crea tres cuentas a la vez y sus empresas una
tras otra, así que este defecto no la afectaba. No cambia la causa, la
evidencia ni la recomendación.

Efecto para un cliente: dos personas que crean su empresa en el mismo
instante; una ve un error y tiene que volver a enviar. No se pierde ni se
mezcla nada. Hoy el alta es poco frecuente, así que es improbable en la
práctica, pero es un defecto real y crecería con el volumen.

## 6. Alternativas

| | Alternativa | Qué cambia | A favor | Riesgos y costos |
| --- | --- | --- | --- | --- |
| A | Abrir la transacción de `createOrganization` con `LOCKING_TRANSACTION` (READ COMMITTED) | Una línea en `organizations.ts`. Sin esquema | Quita la causa: en READ COMMITTED la lectura del disparador no deja candado de hueco (medido: 0 de 196). Es la regla que el proyecto ya exige a toda transacción que bloquea y luego decide, y es lo que ya hace `createDemoCompany`. La transacción sigue siendo una sola: todo o nada | Cambia el aislamiento de esa transacción. Sus lecturas (membresías de la persona, almacén principal) quedan protegidas por los candados que ya toma (la fila de la persona y la de la empresa nueva), así que no se identificó ningún efecto, pero hay que probarlo: dos envíos de la misma cuenta siguen creando una sola empresa. No protege a quien llame a `ensureDefaultLocation` desde otra transacción en REPEATABLE READ (scripts y ayudante de pruebas) |
| A+ | A, y además que `ensureDefaultLocation` rechace una transacción que no esté en READ COMMITTED | Una lectura de `@@transaction_isolation` y un error claro; actualizar los tres scripts, el ayudante de pruebas y las llamadas de `tests/platform/locations.int.test.ts` para que abran su transacción con `LOCKING_TRANSACTION` | Convierte la regla en algo que no se puede olvidar: un llamador nuevo falla en la primera prueba, no en producción bajo carga | Una consulta más por alta de empresa. Toca cinco archivos fuera de `src/` y cambia opciones de transacción en una prueba existente (no sus comprobaciones) |
| B | Que el disparador no lea para «General» (`NEW.isDefault = 1`) | Migración que reemplaza `location_tree_insert` | Vale para cualquier llamador y cualquier aislamiento. La unicidad de «General» ya la garantiza el índice único `(organizationId, facilityId, isDefault)` | **Cambia la base de datos: necesita autorización.** MySQL reemplaza un disparador en dos pasos (quitar y crear), con un instante sin él durante el despliegue. No se probó: solo se midió quitarlo entero |
| C | Sustituir la comprobación del disparador por un índice único sobre una columna calculada (`COALESCE(parentId, '')`) | Migración con columna generada e índice; quitar esa rama del disparador | Es la forma estructural: la unicidad la da un índice y no una lectura | **Cambio de esquema: necesita autorización.** Prisma no modela columnas generadas; hay que comprobar que los datos existentes no tengan repetidos (incluidas ubicaciones archivadas). Es el cambio más grande para un defecto de prioridad baja |
| D | Un candado global para dar de alta empresas de una en una | Un candado nuevo antes del alta | Sencillo | Mete un cuello de botella y un candado más en el orden global, para evitar algo que A evita sin candados |
| E | Reintentar el alta cuando MySQL la mata | Un bucle alrededor de la transacción | — | **No se recomienda.** No quita la causa, la esconde; con muchas altas a la vez los reintentos vuelven a chocar; y la regla del proyecto es investigar un interbloqueo, no taparlo con reintentos |

## 7. Recomendación

**A**, con la prueba de la sección 8. Es el cambio más chico que quita la
causa, no toca el esquema, conserva una sola transacción (todo o nada),
no cambia nada del comportamiento de las ubicaciones y deja el alta de
una empresa igual que la de una demostración.

**A+** queda a decisión del fundador: es más seguro a futuro y sigue sin
tocar el esquema, pero amplía el cambio a scripts y a una prueba
existente.

**B** y **C** quedan anotadas como endurecimiento posterior, solo si el
fundador quiere además proteger a llamadores en REPEATABLE READ desde la
base; las dos necesitan autorización para cambiar la base.

## 8. Cómo se demostrará que funciona y que no rompe nada

1. **Prueba de concurrencia nueva**, contra MySQL real y con el servicio
   real `createOrganization`: rondas de 2, 4, 8 y 16 altas a la vez (las
   mismas 196 altas de los experimentos). Exige que todas respondan bien,
   que cada empresa tenga exactamente un almacén principal, tres niveles,
   un «General», una membresía titular y su línea de bitácora, y que no
   exista ninguna empresa de más ni de menos.
2. **Que la prueba detecta el defecto:** con el código de hoy esa prueba
   falla siempre (10 de 10 rondas de cuatro, 6 de 6 de ocho y 3 de 3 de
   dieciséis, en dos corridas). Se mostrará fallando antes del cambio y
   pasando después, y otra vez fallando al deshacer el cambio.
3. **Estabilidad:** la prueba nueva se correrá 20 veces seguidas después
   del cambio; cualquier falla se investiga, no se repite.
4. **Sin regresiones:** las pruebas existentes del alta (dos envíos de la
   misma cuenta crean una sola empresa; `ensureDefaultLocation` repetido y
   concurrente sobre la misma empresa) deben seguir pasando sin tocarlas.
5. **Devolver la simultaneidad** a `isolation.int.test.ts` y
   `dependencies.int.test.ts`, que en MOD-B pasaron a crear sus empresas
   una tras otra, y registrar en `defectos.md` el cambio de estado de
   D-03 con su evidencia.
6. Suite completa en local, `check` y `build`, y CI sobre el commit.
7. Si se elige A+: además, que `ensureDefaultLocation` rechace con un
   mensaje claro una transacción en REPEATABLE READ.

## 9. Lo que no se comprobó

- El alta desde el navegador contra la app compilada; todo se midió
  llamando al servicio.
- `createDemoCompany` con varias altas a la vez (se midieron sus mismos
  pasos, no el servicio).
- El servidor: se supone el mismo MySQL 9.4 con el aislamiento por
  omisión. No se consultó.
- La alternativa B tal como se describe (se midió quitar el disparador
  entero, no la variante que solo exceptúa «General»).
- Varias instancias de la aplicación a la vez.

## 10. Resultado de la corrección (alternativa A)

El fundador aprobó la alternativa A el 2026-12-05 y dejó fuera la A+.
Antes de cambiar nada se confirmó que el código seguía siendo el del
diagnóstico: la transacción de `createOrganization` se abría sin
opciones y el aislamiento por omisión de la base era REPEATABLE READ.

### 10.1 Qué cambió

| Archivo | Cambio |
| --- | --- |
| `src/platform/tenancy/organizations.ts` | La transacción del alta se abre con `LOCKING_TRANSACTION` (READ COMMITTED). Dos líneas: la importación y la opción de la transacción. Sus pasos no cambiaron |
| `tests/platform/organization-creation-concurrency.int.test.ts` | Prueba nueva (10.2) |
| `tests/modularity/isolation.int.test.ts`, `tests/modularity/dependencies.int.test.ts` | Vuelven a crear sus dos empresas a la vez, como antes de MOD-B. Sus comprobaciones no cambiaron |

No se tocó el disparador, el esquema, las migraciones,
`ensureDefaultLocation` ni ninguna otra función de ubicaciones. No hay
reintentos.

### 10.2 La prueba

Contra MySQL real y con el servicio real, sin sustitutos: rondas de 2, 4,
8 y 16 altas en el mismo instante (30, 10, 6 y 3 rondas: 196 altas por
corrida). En cada ronda exige que ninguna alta falle; que haya tantas
empresas como cuentas, todas distintas, y ninguna de más; que cada
empresa tenga exactamente un almacén principal sin archivar, tres
niveles, una sola ubicación, «General», por omisión, en su almacén, sin
padre y sin archivar, una membresía activa y una línea de bitácora del
alta; y que cada cuenta tenga una sola membresía, en su propia empresa.

### 10.3 Evidencia

| Paso | Resultado |
| --- | --- |
| Prueba con el código anterior | Falla 4 de 4 casos, en la primera ronda de 2, 4, 8 y 16 a la vez: «Transaction failed due to a write conflict or a deadlock» |
| Prueba con la corrección | Pasa 4 de 4: 196 altas simultáneas, todas completas |
| 20 corridas seguidas con la corrección | 20 de 20 pasan: 3,920 altas simultáneas, ninguna falla, ninguna empresa a medias |
| Corrección deshecha temporalmente | Vuelve a fallar 4 de 4, en 3 corridas de 3 |
| Corrección restaurada | Archivo idéntico al corregido; la prueba vuelve a pasar |
| Pruebas existentes del alta, ubicaciones, demostración, aislamiento, modularidad y orden de candados | 25 archivos, 420 pruebas, todas pasan. Incluye, sin tocarlas, «dos envíos de la misma cuenta crean una sola empresa» y `ensureDefaultLocation` repetido y a la vez sobre la misma empresa |
| Suite completa, `check` y `build` en local | `npm run check` (tipos, lint, límites de arquitectura, formato y toda la suite): 311 archivos, 3,916 pruebas, todas pasan, en 28 min 49 s en el contenedor de trabajo. `npm run build` compila |
| CI | Corrida 47571639766 de GitHub Actions sobre `5a0e281`: en verde (tipos, lint, límites, formato, 311 archivos y 3,916 pruebas, compilación y auditoría de dependencias). Duró 27 min 29 s; ver 10.5 |

### 10.4 Riesgos que quedan

- **Otros llamadores de `ensureDefaultLocation` siguen en REPEATABLE
  READ:** los scripts `seed-dev`, `test-company` y `load-test`, y el
  ayudante de pruebas `createTestOrganization`. Si alguno crea empresas a
  la vez puede dar el mismo interbloqueo. Ninguno lo hace hoy y ninguno
  corre en producción. Cerrarlo es la alternativa A+ (o B y C, que cambian
  la base); ninguna está aprobada.
- **`createDemoCompany`** ya abría su transacción en READ COMMITTED; no se
  midió con varias altas a la vez.
- No se probó desde el navegador ni contra la app compilada, ni en el
  servidor, ni con varias instancias de la aplicación. El servidor no se
  consultó.
- El cambio de aislamiento se revisó paso por paso: la cuenta de
  membresías se lee después de tomar el candado de la fila de la persona,
  así que en READ COMMITTED ve lo último confirmado, y las demás lecturas
  son de filas que la propia transacción acaba de crear. No se identificó
  ningún efecto y las pruebas existentes pasan, pero no hay otra evidencia
  que esa.

### 10.5 Duración de CI

La corrida tardó 27 min 29 s, por encima de los 25 minutos que el
fundador fijó como señal, con un límite de 30. No lo causa este cambio:

- La prueba nueva tardó 2.9 s en CI.
- Los 310 archivos que no cambiaron tardaron, de forma pareja, 1.58 veces
  más que en la corrida anterior (suma de 617 s a 973 s; por archivo, la
  mediana es 1.59 y el 80 % queda entre 1.40 y 1.72). También instalar
  dependencias (53 s a 74 s), preparar las bases (18 s a 29 s) y compilar
  (59 s a 90 s). Es la máquina que asignó GitHub.
- Las tres corridas del 2026-12-05 sobre esta rama: 25 min (MOD-D1, con
  menos pruebas), 18 min (MOD-B) y 27 min (D-03).

El fundador autorizó el 2026-12-05 subir el límite a 40 minutos y nada
más (`timeout-minutes` del trabajo «Revisión y pruebas» de
`.github/workflows/ci.yml`). La corrida 47585879746, sobre `6e1bed8` y
ya con ese límite, terminó en verde en 21 min 30 s.
