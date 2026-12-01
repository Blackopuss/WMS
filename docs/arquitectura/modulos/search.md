# Plataforma: búsqueda global (`platform/search`)

## Responsabilidad

Una caja que busca productos, ubicaciones, lotes, series, tarimas y documentos
por número (WMS-66, ADR 0081). La plataforma corre las fuentes; cada módulo
declara las suyas y `src/modules/registry/search.ts` las junta en
`searchSources`. No importa módulos y no consulta la base por su cuenta.

## Servicios públicos (`index.ts`)

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Contrato | `sources.ts` | tipos `SearchSource` (`kind` `modulo.cosa`, `label`, `permission` de lectura de la pantalla que abre, `hint`, `limit` 1 a 20, `moreHref`, `search`), `SearchHit` (`title`, `detail`, `href` propio, `exact`), `SearchQuery`, `SearchActor`; `assertValidSearchSources` (clave única, permiso conocido y solo de lectura o exportación, tope válido) |
| Motor | `run.ts` | `runGlobalSearch(actor, texto, fuentes)`: un `loadSubject` y un `getEntitlements` para todas, corre solo las fuentes con `can` + `entitles`, cada una con su tope + 1, descarta `href` que no sean rutas propias, deja vacío un grupo cuya fuente lanza un `AppError`; `open` = el único resultado si es exacto. `searchQueryOf` (texto con `normalizeSearch`, hasta 6 palabras) |
| Números | `numbers.ts`, `by-number.ts` | `documentNumber(prefijo, texto)` (puro: «PS-0012», «ps 12», «PS12»); `documentNumberQuery(prefijo, texto)` (puro, WMS-101: número exacto, rangos de los números cuyos dígitos mostrados empiezan con lo escrito, «solo las letras» y si está completo como se imprime); `searchByNumber` (fuente que busca las filas por número, la exacta primero y luego las del inicio, más recientes primero, hasta 5, y confirma cada una con el servicio de la ficha); `searchIdPath` |

## Reglas

- Un documento por número se confirma con el getter de su ficha: si responde
  `null`, no se lista ni se cuenta.
- Las fuentes de texto corren en cada búsqueda y leen con una consulta propia
  que repite las condiciones de su lista (empresa, almacén, alcance,
  archivados), sin volver a revisar permisos: ya lo hizo el motor una vez. Una
  condición nueva en esas listas se repite en su fuente.
- `fittingMoreHref`: «Ver todos» con las primeras palabras que caben en una
  dirección.
- Nunca costos: título y una línea.
- Sin tablas propias, sin escrituras, sin ruta en la API.

## Quién la usa

Pantalla `/buscar` (enlace «Buscar» del menú cuando alguna fuente está
abierta para la persona; lo decide el layout sin consultas).

## Consola interna (WMS-111, ADR 0102)

La misma área ofrece la búsqueda del personal de plataforma:

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Núcleo compartido | `run.ts` | `collectSearch(fuentes, consulta, ayuda, buscar)`: corre las fuentes ya permitidas con su tope + 1, deja vacío un grupo cuya fuente lanza un `AppError`, descarta direcciones ajenas, arma grupos, «Ver todos» y `open`. Lo usan `runGlobalSearch` y `runConsoleSearch` |
| Motor de la consola | `console.ts` | `runConsoleSearch(usuario, texto, fuentes)`: comprueba una vez al personal con `assertStaffPermission(…, "console.dashboard.read")` y corre las fuentes cuyo permiso tiene su rol; contrato `ConsoleSearchSource` (clave `console.cosa`, permiso `console.*.read` de la pantalla que abre, tope 1 a 20, `search(viewer, consulta, tope)`); `assertValidConsoleSearchSources` |
| Fuentes | `console-sources.ts` | `consoleSearchSources`, que delegan en `searchCompaniesForStaff`/`searchDemosForStaff` (`platform/billing`) y `searchTicketsForStaff` (`platform/support`): empresas (`console.company.read`; correo del titular solo con `console.company.contact.read`), tickets (`console.ticket.read`; número `TK-…` en todas las empresas o asunto) y demostraciones (`console.demo.read`) |

- El área de búsqueda no lee la base: los servicios de cada área leen todas
  las empresas con `db` (como las listas de la consola) y cada uno vuelve a
  comprobar el permiso de su pantalla con `assertStaffPermission`.
- Buscar no deja rastro en la bitácora de plataforma (el texto puede traer
  datos personales); los rechazos sí, sin el texto.
- La fuente de artículos de la base de conocimiento (WMS-110,
  `searchArticles(viewer, texto, tope)`) se agrega como una entrada más de
  `consoleSearchSources` con su permiso de lectura.
- Índices `support_ticket(number, createdAt)` (un número en todas las
  empresas) y `support_ticket(createdAt, id)` («TK» sin dígitos, los más
  recientes primero). El asunto se busca solo con 3 caracteres o más.
- «Ver todos» de Empresas abre `/interno/empresas?q=…`, que busca palabra
  por palabra igual que la consola.
- Pantalla `/interno/buscar` (enlace «Buscar» para todo el personal).

## Pruebas

`tests/platform/global-search.int.test.ts`, `tests/platform/console-search.int.test.ts` y `src/platform/search/numbers.test.ts`.
