# ADR 0109 — Arquitectura modular: núcleo, módulos y dependencias

Fecha: 2026-12-05 · Estado: aceptada (decisiones del fundador del 2026-12-05) ·
Paso: MOD-A · Amplía ADR 0007 (módulos) y ADR 0008 (modelo comercial) ·
Reemplaza la propuesta de `docs/arquitectura/AUDITORIA_MODULARIDAD.md`
(2026-12-01)

Este ADR solo fija la arquitectura y sus límites. No cambia código, esquema
ni derechos de ninguna empresa. El detalle vive en
`docs/arquitectura/modularidad/`.

## Contexto

El producto es un solo WMS multiempresa donde cada empresa enciende módulos
según su plan. Activar y quitar los cuatro módulos de hoy (Inventario,
Compras, Producción, Calidad) funciona y está probado. Lo que el fundador
pide no existe todavía:

- Un núcleo pequeño que no sepa nada de los módulos.
- Un «Almacén avanzado» y una «Analítica» que se contraten aparte. Hoy viven
  dentro de Inventario.
- Dependencias técnicas justificadas, sin dependencias comerciales
  artificiales.

La auditoría (commit `d797696`, igual a `pruebas` y `main`) midió
importaciones y accesos a tablas y encontró lo que se lista en
`docs/arquitectura/modularidad/excepciones.md`. Lo que más pesa:

1. El núcleo conoce a los módulos por sus tablas (`platform/locations`,
   `platform/catalog`, `platform/billing/company-insights.ts`) y por su
   nombre (catálogo de permisos y roles, propósitos de archivo, capacidades
   de la API, menú).
2. Lo avanzado del almacén no es una carpeta aparte: el núcleo de
   existencias (`movements.ts`) llama a acomodo, cross-docking, capacidad y
   tarimas dentro de su transacción.
3. Las dependencias solo se validan al activar, quitar o asignar un plan; el
   estado de cada módulo se calcula sin mirar a los módulos de los que
   depende.
4. Producción no puede operar sin crear una ubicación de uso «Producción»,
   y eso exige la jerarquía de ubicaciones.
5. Una empresa con Producción y sin Calidad verifica lo producido con el
   código y las tablas del módulo Calidad.

## Decisiones del fundador (2026-12-05)

1. **Inventario** es la base y opera con el almacén principal y la ubicación
   «General». Los productos son de Inventario, no del núcleo.
2. **Almacén avanzado** es un módulo adicional de Inventario: jerarquías,
   varios almacenes, pasillos, racks, capacidad, acomodo, tarimas, olas,
   surtido avanzado, cross-docking y reposición.
3. **Analítica** es un módulo independiente. Consume indicadores que le
   aportan los módulos operativos mediante contratos o registros; nunca
   consulta sus tablas.
4. **Equipos y conteos:** los equipos y las operaciones básicas siguen en
   Inventario. Los conteos básicos funcionan sin Almacén avanzado.
5. **Calidad** depende solo de Inventario. Producción y Compras son
   integraciones opcionales. Esto reemplaza la decisión D9 de noviembre
   («Calidad no se contrata sin Producción»).
6. **Producción** no exige Almacén avanzado: habrá un área de producción de
   sistema por almacén.
7. **Verificación operativa básica** pasa a Inventario, con esta frontera:
   Inventario cuenta, verifica cantidades, registra existencias y decide el
   destino operativo; Calidad pone criterios de aceptación, planes de
   inspección, defectos, muestreo, evidencias y la autorización de
   disposiciones especiales. Inventario no absorbe responsabilidades de
   Calidad.
8. **Empresas existentes:** primero se investiga qué usan. No se retira
   ninguna función ni se cambia ningún derecho comercial sin una estrategia
   de migración aprobada.
9. **Pruebas:** la suite existente se conserva; ninguna prueba se elimina ni
   se debilita para que la suite pase. Se agregan pruebas de contratos,
   integraciones opcionales, aislamiento entre empresas y combinaciones de
   módulos.
10. **Orden de trabajo:** MOD-A → MOD-D1 → MOD-B → MOD-C → MOD-D2. Cada
    etapa espera la aprobación del fundador.

## Decisión

### 1. Tres niveles

| Nivel | Qué es | Regla |
| --- | --- | --- |
| Núcleo | Identidad, empresas, equipo, permisos, plan y módulos, ajustes, bitácora y servicios y motores compartidos | No importa módulos, no lee tablas de módulos y no nombra a ningún módulo |
| Consola interna | Lo que usa el personal del proveedor (personal, mesa de ayuda, base de conocimiento, consola de planes) | Es del proveedor, no de las empresas. Lee de los módulos solo por aportaciones |
| Módulos | Inventario (base), Almacén avanzado, Analítica, Compras, Producción, Calidad | Cada uno declara sus dependencias; solo se relacionan por interfaz pública o por registro |

### 2. Cuatro tipos de relación en el contrato

| Tipo | Significado | Efecto |
| --- | --- | --- |
| `dependsOn` | Obligatoria: el módulo no funciona sin el otro | Se valida al activar, quitar y asignar plan, y también en el estado efectivo |
| `integratesWith` | Opcional: funciones que solo existen con los dos activos | Declarada; el código de la integración no corre si falta uno |
| `conflictsWith` | Incompatibles | Se rechaza la activación. Hoy no hay ninguno |
| `uses` | Servicios del núcleo | Informativo |

Dependencias definitivas:

| Módulo | `dependsOn` | `integratesWith` |
| --- | --- | --- |
| Inventario | — | Producción |
| Almacén avanzado | Inventario | Compras, Producción, Calidad, Analítica |
| Analítica | Inventario | Almacén avanzado, Compras, Producción, Calidad |
| Compras | Inventario | Almacén avanzado, Calidad, Analítica |
| Producción | Inventario | Almacén avanzado, Calidad, Analítica |
| Calidad | Inventario | Producción, Compras, Almacén avanzado, Analítica |

Una integración la declaran los dos lados, salvo cuando el otro lado ya
depende del primero (Inventario integra Producción y Producción depende de
Inventario). El registro lo valida al arrancar. La tabla se corrigió el
2026-12-05 (MOD-B): antes listaba las integraciones de Analítica y de
Almacén avanzado con Calidad solo desde un lado.

Hasta MOD-C1 los contratos reales son los de los cuatro módulos que
existen: Inventario integra Producción; Compras integra Calidad;
Producción integra Calidad; Calidad **sigue dependiendo de Producción**
(E-52) e integra Compras. El cambio de Calidad a «depende solo de
Inventario» y los módulos Almacén avanzado y Analítica llegan con MOD-C1,
porque cambian lo que se puede contratar.

### 3. Estado efectivo

Un módulo está activo solo si él y todos los módulos de los que depende
están activos. Si una dependencia está en solo lectura o falta, el módulo
baja a solo lectura. Hoy `entitlements.ts` calcula cada módulo por separado.

Cómo quedó implementado (MOD-B, 2026-12-05):

- El cálculo vive en `src/platform/entitlements/module-relations.ts`
  (`effectiveModuleStates`, pura) y se aplica en la única función que
  convierte filas de derechos en estados (`effective` de
  `entitlements.ts`), la que usan `getEntitlements`, `getFreshEntitlements`
  y `readModuleStates`. Por eso vale a la vez para el guard de módulo, los
  roles ligados a un módulo, ajustes, aprobaciones, búsqueda,
  automatizaciones, avisos, procesos y la API.
- Se calcula en cada lectura con las fechas guardadas: una dependencia que
  vence por fecha deja de contar en ese momento en todos los procesos, sin
  invalidar nada, y renovarla devuelve el módulo dependiente sin tocar su
  derecho.
- Un derecho cuya dependencia nunca se contrató tampoco opera (solo
  lectura). Un derecho con una clave que el registro no conoce conserva su
  estado propio.
- El núcleo no importa módulos: el registro (`src/modules/registry`)
  declara el grafo al cargarse (`declareModuleDependencies`) y lo cargan el
  arranque de Next (`src/instrumentation.ts`), el worker y los scripts que
  operan módulos. **Un proceso que evalúa derechos sin el grafo declarado
  falla con `ModuleDependenciesNotDeclaredError`**: nunca calcula como si
  no hubiera dependencias (denegar por omisión).
- `organizationsWithModule` (rondas del worker) exige también las
  dependencias vigentes.
- `Entitlements.waitingFor(módulo)` dice de qué dependencias espera un
  módulo; «Mi plan» lo muestra. Es informativo: la protección está en el
  guard.
- Lo que no cambia: un cambio hecho a mano en un proceso tarda hasta 15 s
  en verse en otro (E-58).

### 4. Dos llaves en el servidor

1. **Permiso con prefijo del módulo** (ya existe): `assertModulePermission`
   exige rol y módulo.
2. **Función que exige módulo** (nueva): para lo que no tiene permiso
   propio. Las olas usan `inventory.outbound.release` y las tarimas
   `inventory.transfer.create`; la llave nueva pide además el módulo dueño
   de la función. Se pone en los ajustes y en los puntos donde nace algo
   nuevo, nunca en los que terminan lo ya empezado.

Ocultar un enlace nunca es la comprobación: las dos llaves viven en los
servicios.

### 5. Inversión por registro

Lo que el núcleo necesita saber de los módulos se lo aporta cada módulo por
`src/modules/registry`, como ya pasa con avisos, aprobaciones, procesos,
búsqueda, ajustes, trabajos y `moduleOpenWork`. Aportaciones nuevas: qué
impide archivar un almacén o un producto, cifras de la consola, propósitos
de archivo, capacidades de la API, secciones del menú, pasos de la guía
inicial, orígenes de verificación e indicadores.

### 6. Congelar, no amputar

Quitar un módulo nunca borra ni cancela. Sus datos quedan en solo lectura,
lo abierto se puede terminar y no se crea nada nuevo. Para Almacén
avanzado: las ubicaciones y almacenes que ya existen se siguen usando para
mover existencias; su estructura deja de poder cambiarse y los modos
avanzados se leen como apagados para lo nuevo.

### 7. Almacén avanzado en dos capas

- **Separación comercial (MOD-C1):** el módulo existe, con su contrato, su
  llave en ajustes y puntos de creación, y sus permisos.
- **Separación física (MOD-C2):** solo las hojas se mueven a
  `src/modules/warehouse`. Los ganchos que corren dentro de la transacción
  de existencias (acomodo, cross-docking, capacidad, contenido de tarimas)
  se quedan en Inventario, dormidos sin el módulo. Sacarlos pondría en
  riesgo el orden de candados (ADR 0074) y la regla del fundador de no
  tocar el núcleo de movimientos y existencias.

### 8. Analítica como anfitrión

El módulo Analítica es dueño de periodos, comparación, exportación,
pantallas y permisos `analytics.*`. Cada módulo operativo aporta sus
indicadores por registro, con el permiso y los módulos que exige cada uno,
igual que hoy aporta sus fuentes de búsqueda. El cálculo se queda junto a
los datos de su módulo, así un indicador usa la misma condición que la lista
que abre. Analítica no importa módulos operativos ni lee sus tablas.

### 9. Verificación: núcleo operativo en Inventario, criterios en Calidad

La verificación (documento `IN-0001`) se parte por responsabilidad, sin
renombrar tablas ni cambiar números. Inventario es dueño de iniciar,
retener, contar, registrar faltantes, decidir destino y cancelar. Calidad
se conecta por un puerto y agrega plan, muestreo, defectos, evidencia
obligatoria, liberación de cuarentena y autorización de pérdidas. Los
orígenes («producido», «recibido», «devuelto», «otro») los aporta el módulo
dueño de cada documento con su permiso. Detalle en
`docs/arquitectura/modularidad/responsabilidades.md`, sección 3.

### 10. Lugar mínimo

El núcleo conserva el almacén principal, la ubicación «General» y el
mecanismo de alcance. Las ubicaciones de sistema («Preparación», tránsito y
la nueva «Área de producción») no dependen de niveles de jerarquía. Todo lo
demás de ubicaciones es de Almacén avanzado.

## Lo que no se hace

- Microservicios, paquetes separados o una base por módulo. Un solo código
  y un solo esquema: por eso una tabla de un módulo apagado existe vacía y
  ninguna consulta se rompe.
- Sacar de Inventario la escritura de existencias. El saldo cambia en un
  solo lugar, con sus candados y su reconciliación.
- Renombrar o borrar tablas, columnas o claves de ajustes. Las migraciones
  son solo de expansión.
- Versiones distintas por cliente.

## Consecuencias

- El contrato de módulo y el guard salen de `platform/billing`; eso rompe
  el ciclo de diez áreas del núcleo.
- `platform/catalog` pasa a Inventario, `platform/locations` se parte y
  `platform/contacts` (proveedores) pasa a Compras.
- Hay dos módulos y un prefijo de permisos nuevos por módulo
  (`warehouse.*`, `analytics.*`). Los roles no cambian; cambia a qué módulo
  pertenece cada permiso.
- Con seis módulos hay 32 combinaciones válidas más «solo núcleo». Se
  prueban todas con un barrido automático y ocho de ellas con su recorrido
  completo.
- Toda excepción a estas reglas queda listada con su evidencia y la etapa
  en que desaparece. Una prueba de arquitectura impedirá que aparezcan
  nuevas.

## Riesgos

| Riesgo | Cómo se contiene |
| --- | --- |
| Tocar candados o transacciones de existencias | Los ganchos no salen de Inventario; lo que mueve archivos que escriben existencias lleva revisor independiente y las pruebas de `lock-order` |
| Una empresa pierde una función | Investigación previa con consulta de solo lectura y estrategia de migración aprobada antes de MOD-C1 |
| Inventario absorbe Calidad | Frontera escrita por operación y por dato; una prueba de arquitectura la vigila |
| El estado efectivo cambia el comportamiento de empresas con vigencias distintas por módulo | Se mide antes con la consulta y se prueba en MOD-D1 |
| Permisos renombrados guardados como texto | Se buscan antes (requisitos de avisos en cola, capacidades de llaves de API) |

## Pendiente de decidir

Está en `docs/arquitectura/modularidad/README.md`, sección «Decisiones
abiertas». Ninguna bloquea MOD-D1.

La implementación de MOD-C1 se fija en el ADR 0110 (2026-12-05), que
adelanta dos piezas con alcance limitado por decisión del fundador: la
segunda llave de la sección 4 (antes MOD-B2) y el puerto del origen
«producido» de la sección 9 (antes MOD-C2), este definido en Inventario.
