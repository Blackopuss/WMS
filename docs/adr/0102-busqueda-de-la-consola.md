# ADR 0102 — Búsqueda de la consola interna

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-111 (entrega del «WMS
Operations Center») · Usa ADR 0081 (búsqueda global de la app), ADR 0096
(roles del personal y bitácora de plataforma), ADR 0097 (ficha de empresa en
la consola), ADR 0098 (mesa de ayuda) y ADR 0089 (empresa de demostración)

## Contexto

El personal de plataforma llega a la consola con un dato suelto: el nombre
de una empresa, un número de ticket que le dictan por teléfono («el TK-0012»),
un correo del titular o el identificador de una empresa que aparece en un
registro del servidor. Hoy tiene que adivinar en qué pantalla buscarlo
(Empresas, Soporte, Demostraciones) y cada una filtra distinto. La app ya
tiene una caja única (`/buscar`, ADR 0081) con su normalización del texto y
su lectura de números incompletos; la consola necesita lo mismo, con los
permisos del personal (`console.*`) en lugar de los de una empresa.

## Flujo operativo

1. Quien es personal de plataforma abre «Buscar» en la barra lateral de la
   consola (`/interno/buscar`). El enlace aparece a todo el personal: todos
   tienen `console.dashboard.read`.
2. Escribe un nombre, un número de ticket completo o a medias («TK-12»,
   «tk 12», «TK-00»), un correo o un identificador de empresa, y envía.
3. La pantalla muestra los resultados agrupados (Empresas, Tickets,
   Demostraciones) solo de los grupos que su rol puede abrir; cada fila abre
   la ficha correspondiente, que vuelve a comprobar el permiso.
4. Si lo escrito es exactamente el número completo de un ticket, el
   identificador o el correo exacto del titular de una empresa, o el nombre
   exacto de una empresa, y es el único resultado de toda la búsqueda, la
   pantalla abre ese registro directamente (como un lector en la app).
5. Sin texto, la pantalla dice qué puede buscar ese rol.

## Decisión

### Motor: un modo de consola sobre el mismo núcleo

El motor de la app (`runGlobalSearch`) carga el sujeto de una empresa y sus
derechos (`loadSubject`, `getEntitlements`): no sirve para el personal, que
no actúa dentro de una empresa. En lugar de duplicarlo:

- `src/platform/search/run.ts` separa lo que no depende de quién busca:
  `searchQueryOf` (texto con `normalizeSearch`, hasta 6 palabras) y
  `collectSearch(fuentes, consulta, buscar)` (corre las fuentes permitidas a
  la vez con su tope + 1, deja vacío un grupo cuya fuente lanza un
  `AppError`, descarta direcciones que no son propias, arma los grupos,
  «Ver todos» y `open`). `runGlobalSearch` lo usa sin cambiar su resultado.
- `src/platform/search/console.ts` agrega `runConsoleSearch(usuario, texto,
  fuentes)` y el contrato `ConsoleSearchSource` (clave `console.cosa`,
  etiqueta, ayuda, tope de 1 a 20, **permiso `console.*` de la pantalla que
  abre**, `search(viewer, consulta, tope)`); `assertValidConsoleSearchSources`
  rechaza clave repetida o mal escrita, permiso que no existe o que no es de
  lectura (`console.*.read`) y tope fuera de rango.
- `runConsoleSearch` es el servicio: comprueba **una vez** al personal con
  `assertStaffPermission(usuario, "console.dashboard.read")` (si no es
  personal deja el evento `DENIED` de siempre y responde vacío) y corre solo
  las fuentes cuyo permiso tiene su rol (`staffRoleCan`).
- Los números se leen con la misma `documentNumberQuery` («TK», ancho 4) y
  el texto con la misma `normalizeSearch`; `%`, `_` y `\` se escapan antes
  de cada `contains`.

Las fuentes (`consoleSearchSources`, en `src/platform/search/console-sources.ts`)
solo describen el grupo y llaman al servicio del área dueña de los datos,
que es la que puede leer todas las empresas con `db` (el área de búsqueda no
lo tiene permitido, PLT-12): `searchCompaniesForStaff` y
`searchDemosForStaff` en `platform/billing` (`console-search.ts`) y
`searchTicketsForStaff` en `platform/support` (`console.ts`), igual que
`listCompaniesForStaff`, `listTicketsForStaff` y `listDemoCompanies`. Cada
uno es un servicio público y por eso **vuelve a comprobar** el permiso de su
pantalla con `assertStaffPermission` (el correo del titular lo decide con el
rol que devuelve esa comprobación) y acota tope, palabras y rangos que
recibe. El servicio de tickets recibe el número ya leído con
`documentNumberQuery` (así `support` no importa `search`).

### Fuentes

| Grupo | Permiso | Busca | Muestra | Abre |
| --- | --- | --- | --- | --- |
| Empresas | `console.company.read` | cada palabra en el nombre; el identificador exacto; con `console.company.contact.read`, además el correo del titular (cada palabra o exacto) | nombre y «Demostración» si lo es; con el permiso de contacto, el correo del titular | `/interno/empresas/<id>` |
| Tickets | `console.ticket.read` | número `TK-…` completo o a medias (de todas las empresas: el mismo número existe en varias y se lista cada uno con su empresa); si no es número y tiene al menos 3 caracteres, cada palabra en el asunto | «TK-0012 · asunto» y «empresa · estado» | `/interno/soporte/<id>` |
| Demostraciones | `console.demo.read` | cada palabra en el nombre de la empresa | nombre y estado de la preparación | `/interno/demostraciones/<id>` |

Topes: 8 empresas, 8 tickets, 5 demostraciones. Orden: lo exacto primero;
empresas por nombre; tickets por número exacto y luego los más recientes;
demostraciones las más recientes.

Nada de lo que un rol no puede ver aparece ni se cuenta: una fuente sin
permiso no corre (su grupo no existe y no está en la ayuda), y el correo del
titular no se busca ni se muestra sin `console.company.contact.read`
(Soporte y Consulta no lo tienen). Por rol:

- ADMIN: empresas (con correo), tickets y demostraciones.
- SUPPORT: empresas (sin correo) y tickets. Nunca personas de una empresa
  (WMS-105.1): no hay fuente de usuarios.
- BILLING: empresas (con correo) y demostraciones.
- VIEWER: empresas (sin correo).

### Base de conocimiento (WMS-110)

**Hecho al unir (2026-12-01):** la fuente `console.articles` («Artículos de
la base de conocimiento», permiso `console.kb.read`, tope de 5) llama a
`searchArticles`, que vuelve a comprobar el permiso y solo devuelve
artículos publicados; busca por título, clave o texto y nunca abre un
artículo por sí sola. La ven los cuatro roles. La prueba de costo subió su
tope en 2 sentencias.


Los artículos los construye otro paso a la vez (WMS-110), que dejará
`searchArticles(viewer, texto, tope)`. El contrato de este paso ya los
admite: la fuente es una entrada más de `consoleSearchSources` con el
permiso de lectura de la base de conocimiento, que llama a
`searchArticles` con el `viewer` ya validado. Si WMS-110 no se unió antes
que este paso, quien coordina la agrega al unir.

### Rastro en la bitácora de plataforma

Buscar **no deja rastro**: es una lectura como abrir una lista, y el texto
puede traer correos o nombres de personas (no se guarda en ningún lado ni se
escribe en el registro del servidor). Lo que sí queda es lo de siempre: un
intento de quien no es personal deja `console.access_denied` (pantalla) o
`console.permission_denied` (servicio), sin el texto. Abrir una ficha sigue
igual que antes.

### Abrir directo

Como en la app (ADR 0081): un solo resultado en toda la búsqueda y exacto
(número completo de ticket como se imprime, identificador de empresa, correo
exacto del titular para quien puede verlo, nombre exacto de la empresa sin
distinguir mayúsculas) abre su ficha con `redirect`. Un número de ticket que
existe en dos empresas da dos resultados y no abre nada.

### Costo

Una consulta para comprobar al personal, y por cada fuente que corre una para
volver a comprobar el permiso y una (dos para un número de ticket: el exacto
y los que empiezan igual) para leer, siempre acotada por su tope (las listas no cuentan filas). Dos índices nuevos en `support_ticket`
(migración `20261201160000_wms111_ticket_number`, de expansión):
`(number, createdAt)`, porque el número se busca en todas las empresas y los
índices que ya había empiezan por `organizationId`; y `(createdAt, id)`, para
que «TK» sin dígitos (todos los tickets, los más recientes primero) lea el
índice hacia atrás y se detenga en el tope en lugar de ordenar toda la tabla.
El asunto solo se busca si no es un número y lo escrito tiene al menos 3
caracteres (`TICKET_SUBJECT_MIN`); sigue siendo un `contains` que puede
recorrer la tabla, con el mismo orden por `(createdAt, id)` y el tope, como
la lista de tickets. El nombre de una empresa se busca con `contains`, que
recorre la tabla de empresas, como la lista de Empresas.

«Ver todos» de Empresas lleva a `/interno/empresas?q=…` con las mismas
palabras, y esa lista busca palabra por palabra (hasta 6, cada una en el
nombre o, con permiso de contacto, en el correo del titular), igual que la
consola: la lista muestra lo mismo que anunció la búsqueda. Antes la lista
buscaba la frase completa como un solo `contains`.

`tests/platform/console-search.int.test.ts` cuenta las sentencias de su
propio proceso (evento `query` de Prisma con `WMS_QUERY_EVENTS=1`) y fija un
máximo: 11 para un texto y 13 para un número de ticket (medido).

## Decisiones que el fundador puede cambiar

- Que buscar no deje rastro en la bitácora de plataforma.
- Que una lectura exacta abra el registro (también por nombre exacto de
  empresa).
- Que los tickets se busquen por número y asunto (no por el texto de los
  mensajes).
- Los topes de cada grupo.
- Que no haya fuente de personas, pagos ni eventos de la bitácora.

## Consecuencias

- Una sección nueva de la consola que valga la pena buscar declara su fuente
  en `consoleSearchSources` con el permiso de su pantalla y agrega su caso a
  la prueba (permisos por rol y costo).
- `runGlobalSearch` y `/buscar` de la app no cambian de comportamiento.

## Pendiente

- Buscar en los mensajes de los tickets, en pagos y en la bitácora.
- Pantalla sin revisar con lector de pantalla real.
