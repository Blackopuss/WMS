# Informe de MOD-D1 · Red de seguridad

2026-12-05 · Rama `Reacomodo` · ADR 0109 · Estado: entregada, por aprobar.

MOD-D1 agrega pruebas y nada más. No cambió ningún archivo de `src/`, el
esquema, `package.json` ni ninguna prueba existente. MOD-B no empieza sin
la aprobación de este informe.

## 1. Pruebas agregadas

Todo está en `tests/modularity/` (8 archivos de prueba, 63 pruebas) y
`tests/setup/modules.ts`. Corren contra MySQL real, sin mocks, dentro de la
suite de integración de siempre (`npm test`).

| Archivo | Pruebas | Qué demuestra |
| --- | --- | --- |
| `architecture.int.test.ts` | 14 | Quién lee, bloquea y escribe cada tabla; importaciones entre áreas; ciclo del núcleo; archivos del núcleo que nombran permisos de módulos; dueño de cada pantalla y ruta; enlaces hacia rutas de otro módulo. Compara el código con la lista de excepciones `exceptions.ts` |
| `contracts.int.test.ts` | 9 | Cada ajuste, tipo de aprobación, aviso, documento de proceso, evento de webhook, fuente de búsqueda, automatización, ronda, trabajo y propósito de archivo pertenece a un solo módulo registrado, o al núcleo |
| `combinations.int.test.ts` | 14 | Las combinaciones salen del registro. En cada una: los servicios de los módulos apagados rechazan, la empresa solo recibe menú, ajustes, aprobaciones, búsqueda, automatizaciones y rondas de lo contratado, su recorrido funciona de principio a fin y existencias y valor cuadran |
| `permissions.int.test.ts` | 9 | Para cada combinación, cada rol y cada permiso (11 roles × 154 permisos × 7 combinaciones): se concede exactamente lo que da el rol dentro de los módulos contratados. El titular solo se detiene por el módulo. Una persona en dos empresas recibe en cada una los módulos de esa empresa |
| `lifecycle.int.test.ts` | 6 | Quitar un módulo con trabajo abierto avisa primero, no cambia ninguna fila y lo deja en solo lectura; devolverlo permite terminar lo abierto. Dependencias al activar y al quitar. Un derecho de módulo que el código no conoce no cambia nada. Defecto D-01 registrado |
| `isolation.int.test.ts` | 3 | Dos empresas con módulos distintos trabajando a la vez: ninguna alcanza datos ni módulos de la otra; el titular de una no es nadie en la otra |
| `api.int.test.ts` | 3 | API pública por combinación: lee lo contratado; lo no contratado responde «no existe» y nunca falla |
| `baseline.int.test.ts` | 5 | Nada de lo registrado hoy desaparece: 864 nombres exportados por los módulos, 283 pantallas, acciones y rutas, 154 permisos, 551 permisos por rol, 174 tablas y 346 servicios que rechazan sin su módulo |

Apoyos (sin pruebas propias):

| Archivo | Para qué |
| --- | --- |
| `tests/setup/modules.ts` | Empresa de prueba con una combinación de módulos, combinaciones válidas calculadas del registro y barrido de servicios protegidos |
| `source-scan.ts` | Lee `src/` y saca importaciones y accesos a tablas |
| `exceptions.ts` | Lista de permitidos, cada entrada con su número E-xx |
| `routes.ts` | Dueño de cada prefijo de ruta |
| `journeys.ts` | Recorridos por módulo con los servicios reales |
| `baseline/*.txt` | Línea base |

### Recorridos que ejecuta cada combinación

| Módulo | Recorrido |
| --- | --- |
| Núcleo (siempre) | Equipo, resumen del plan; sin plan, Inventario rechaza |
| Inventario | Producto, entrada, salida, pedido, liberación, surtido, embarque despachado, conteo aplicado, ajuste; todo con solo «General» |
| Compras | Proveedor, orden, envío, recepción completa |
| Producción | Área, receta, orden, liberación, reporte, verificación de lo producido, cierre con faltante |
| Calidad | Catálogo de defectos; y la verificación de lo producido queda marcada como hecha por Calidad |

Al terminar cada combinación se comprueba `reconcileStock` y
`reconcileValue` vacíos y que los módulos no contratados no tienen ninguna
fila de esa empresa.

## 2. Pruebas ejecutadas y resultados

En local, Node 24 y MySQL 9.4.

| Corrida | Resultado |
| --- | --- |
| Suite existente completa, antes de agregar nada (línea base) | 298 archivos, 3,792 pruebas en verde, 26 min 31 s |
| Carpeta nueva `tests/modularity` | 8 archivos, 62 pruebas en verde y 1 falla esperada (D-01), 39 s |
| Suite completa con las pruebas nuevas | 306 archivos, 3,854 pruebas en verde y 1 falla esperada (D-01), 24 min 48 s. Son las 3,792 de antes más las 63 nuevas |
| `npm run typecheck` | Sin errores |
| `npm run lint` | Sin errores (2 avisos que ya existían, en pruebas anteriores) |
| `npm run lint:boundaries` | Todos los casos pasan |
| `npm run format:check` | Sin diferencias |
| `npm run build` | Compila |
| CI en GitHub | En verde. CI solo corre sola en `pruebas`, así que se lanzó a mano sobre `Reacomodo` (commit `4e46d48`, corrida 47497331249): tipos, lint, límites, formato, pruebas, compilación y auditoría de dependencias, 25 min 28 s de un máximo de 30 |

Comprobación de que las pruebas detectan fallas (se alteró a propósito y
se restauró):

| Alteración | Resultado |
| --- | --- |
| Quitar una excepción de la lista (E-34) | La prueba de arquitectura falla |
| Agregar una excepción que no existe en el código | La prueba de arquitectura falla |
| Registrar en la línea base un nombre que no existe | La prueba de línea base falla |

## 3. Excepciones arquitectónicas detectadas

La prueba fija exactamente estas y falla si aparece otra o si alguna deja
de existir sin quitarse de la lista. El detalle está en `excepciones.md`.

| Tipo | Cuántas | Números |
| --- | --- | --- |
| El núcleo lee tablas de módulos | 32 accesos en 4 archivos | E-01, E-02, E-03, E-04 |
| El registro lee una tabla de módulo | 1 | E-06 |
| Un módulo escribe o bloquea tablas de otro | 8 | E-30, E-31, E-32, E-33, E-34 |
| Un módulo lee tablas de otro que no declaró | 12 | E-40, E-41, E-42, E-43, E-45 |
| Ciclo entre áreas del núcleo | 1 ciclo de 10 áreas, 5 pares mutuos | E-20 a E-23 |
| Archivos del núcleo que nombran permisos de módulos | 15 | E-10 a E-18 |
| Áreas del núcleo que usan el cliente sin empresa | 14 | E-57 |
| Servicios de Calidad que atienden a empresas sin Calidad | 10 | E-53 |
| Enlace a otro módulo cuyo control está en su página | 1 | — |

Encontradas por la prueba y que no estaban en MOD-A: E-34, y dos
ampliaciones (E-13 y E-16). Ya están en `excepciones.md`.

Reglas que hoy se cumplen sin excepciones:

- Ninguna pantalla, componente, `lib` ni `server` nombra una tabla.
- El núcleo no importa ningún módulo.
- Un módulo solo importa módulos de los que depende.
- Nadie importa un archivo interno de otra área.
- Ningún módulo usa el cliente sin empresa.
- Toda pantalla y ruta tiene dueño, y toda pantalla de un módulo comprueba
  su módulo o un permiso suyo.

## 4. Defectos encontrados

Registrados en `defectos.md`. Ninguno se corrigió.

| # | Gravedad | Defecto |
| --- | --- | --- |
| D-01 | Media | Un módulo sigue activo cuando el módulo del que depende ya venció. Queda como falla esperada en la suite |
| D-02 | Baja | Se puede crear una llave de la API con capacidades de un módulo no contratado. La llave no lee nada de ese módulo |

Además, cinco observaciones que no son defectos (O-1 a O-5).

## 5. Cobertura de combinaciones

Con los cuatro módulos de hoy hay seis combinaciones válidas, más «solo
núcleo». Se probaron las siete.

| Combinación | Servicios apagados rechazan | Solo ofrece lo contratado | Recorrido y cuadre | Permisos por rol | API |
| --- | --- | --- | --- | --- | --- |
| Solo núcleo | Sí (los 4 módulos) | Sí | Sí | Sí | Sí |
| Inventario | Sí | Sí | Sí | Sí | Sí |
| Inventario + Compras | Sí | Sí | Sí | Sí | Sí |
| Inventario + Producción | Sí | Sí | Sí | Sí | — |
| Inventario + Producción + Calidad | Sí | Sí | Sí | Sí | — |
| Inventario + Compras + Producción | Sí | Sí | Sí | Sí | — |
| Todo | No aplica | Sí | Sí | Sí | — |

Además: aislamiento con dos empresas (todo y solo Inventario) a la vez, y
quitar y devolver Compras con una orden abierta.

No cubierto en esta etapa:

- **Pantallas pintadas en navegador por combinación.** Solo hay una
  revisión estática de dueños de ruta y de enlaces. El recorrido con
  Playwright es de MOD-D2.
- **Combinaciones con Almacén avanzado y Analítica.** Esos módulos no
  existen todavía. Las combinaciones salen del registro: al agregarlos en
  MOD-C1 la matriz crece sola a 32.
- **API de Producción y Calidad.** No tienen rutas públicas.
- **Quitar Producción o Calidad con trabajo abierto.** Lo cubren las
  pruebas existentes de cada módulo; aquí solo se probó Compras.

## 6. Riesgos pendientes

| Riesgo | Detalle | Qué se propone |
| --- | --- | --- |
| El escáner no ve lecturas por relación | Solo detecta llamadas directas al modelo y `lockRows`. Un `where` o `include` que cruza a la tabla de otro módulo no aparece | Se anota como límite; en MOD-B se revisa a mano cada archivo de la lista |
| La línea base solo protege contra desapariciones | Agregar algo no falla, a propósito, para no estorbar el trabajo normal | Suficiente para la regla «no eliminar funciones» |
| El barrido de servicios llama a cada función con datos vacíos | Un servicio que validara lo recibido antes de revisar el módulo no contaría como protegido | Las listas exhaustivas por módulo siguen en las pruebas `module-guard` existentes |
| D-01 sigue vivo | Una empresa con vigencias distintas por módulo puede quedar con un módulo activo sin su dependencia | Lo corrige MOD-B. La consulta de solo lectura dirá si alguna empresa está en ese caso |
| Caché de derechos entre procesos (E-58) | Quitar un módulo tarda hasta 15 s en el otro proceso. No se probó: necesita la app y el worker levantados | MOD-D2 |
| La suite tarda más | 39 s más. En CI la corrida completa tomó 25 min 28 s y el límite es de 30 | Queda poco margen: si MOD-B o MOD-C suman pruebas, hay que subir `timeout-minutes` de CI o partir la corrida, con aprobación |
| Tres excepciones futuras no son visibles todavía | E-05 y partes de E-02 y E-04 aparecerán al mover el catálogo a Inventario | Están descritas en `excepciones.md` |
| Las pruebas nuevas fallan ante cambios normales | Una ruta nueva sin dueño, o una baja en la línea base | Explicado en `AGENTS.md` |

## 7. Confirmación

- **Código de la aplicación:** ningún archivo de `src/` cambió.
- **Esquema:** `prisma/` no cambió. No hay migraciones nuevas.
- **Pruebas existentes:** ninguna se modificó, eliminó ni debilitó. Las
  3,792 siguen en verde.
- **Dependencias y configuración:** `package.json`, ESLint, Vitest y CI no
  cambiaron.
- **Datos de producción:** no se contactó ningún servidor. Todo corrió en
  bases locales de prueba. No se pidieron credenciales.
- **Precios, planes y derechos:** sin cambios.

Archivos que sí cambiaron fuera de `tests/`: documentación de
`docs/arquitectura/modularidad/`, `CHANGELOG.md`, `MEMORY.md` y `AGENTS.md`
(trazabilidad y un párrafo que explica las pruebas nuevas a quien trabaje
en el repositorio; no cambia el alcance de ninguna etapa).

## Cómo correrlas

```bash
npx vitest run --project integration tests/modularity
```

La línea base se regenera solo cuando una baja es intencional y está
aprobada:

```bash
WRITE_MODULARITY_BASELINE=1 npx vitest run --project integration tests/modularity/baseline.int.test.ts
```
