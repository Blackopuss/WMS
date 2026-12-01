# Plataforma: base de conocimiento (`platform/knowledge`)

## Responsabilidad

Artículos internos del personal de plataforma (WMS-110, ADR 0100): se
escriben, publican con versiones inmutables, archivan y restauran desde la
consola (`/interno/conocimiento`), y se ligan a los tickets de la mesa de
ayuda (`/interno/soporte/[id]`). Las empresas no ven nada de esto. No conoce
módulos.

## Servicios públicos (`index.ts`)

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Reglas | `rules.ts` (pura) | Categorías y estados con sus textos, límites, `articleKeyBase` (clave a partir del título) |
| Formato | `format.ts` (pura) | `parseArticleBody` (párrafos, listas y enlaces internos como bloques), `parseInline`, `outsideLinks` |
| Diferencias | `diff.ts` (pura) | `diffLines` por renglón (hasta 2,000 por lado) |
| Artículos | `articles.ts` | `createArticle`, `saveDraft`, `publishDraft`, `editPublishedArticle`, `archiveArticle`, `restoreArticle`, `listArticles` (paginada en la base), `getArticle` (con historial y comparación), `searchArticles(viewerUserId, texto, tope)` |
| Ligas | `ticket-links.ts` | `linkArticleToTicket`, `unlinkArticleFromTicket`, `listTicketArticles` |

## Permisos

- `console.kb.read` (ADMIN, SUPPORT, BILLING, VIEWER): artículos
  publicados. `console.kb.manage` (ADMIN, SUPPORT): todo lo demás y ver
  borradores y archivados.
- Ligar y desligar: `console.ticket.manage` y `console.kb.read`; ver las
  ligas: `console.ticket.read` y `console.kb.read`.
- Cada servicio vuelve a llamar `assertStaffPermission`.

## Tablas

`kb_article` y `kb_article_version` son de plataforma (sin
`organizationId`): el artículo no se borra y su clave, autor y fecha de
creación no cambian; las versiones son inmutables. `support_ticket_article`
es de empresa (en `TENANT_MODELS`): una liga activa por ticket y artículo
(`activeKey` único), se desliga una vez y no se borra.

## Reglas para quien toque la base de conocimiento

- El cuerpo es texto con el formato de `format.ts`; nunca se pinta como
  HTML ni con `dangerouslySetInnerHTML`. Un formato nuevo se agrega al
  analizador con su prueba.
- Cada cambio de un artículo bloquea su fila (`SELECT … FOR UPDATE` en una
  transacción `READ COMMITTED`), vuelve a leer estado y versiones y sube
  `revision`; los formularios mandan la `revision` que tenían a la vista
  (`expectedRevision`) y un guardado sobre otra se rechaza sin escribir.
- Ligar y desligar se rechazan con el ticket cerrado.
- `kb_article.body` es el texto del borrador o una copia del de la última
  versión: quien escriba una versión actualiza también esa copia en la misma
  transacción.
- Ligar escribe con `forOrganization(ticket.organizationId)` y el evento con
  `platformAuditWriterOf(tx)`; la empresa sale de la fila del ticket.
- La bitácora lleva la clave y el número de versión, nunca el cuerpo.
- `searchArticles` devuelve solo publicados; la búsqueda de la consola
  (WMS-111) la usa tal cual.

## Pruebas

`src/platform/knowledge/{rules,format,diff}.test.ts` y
`tests/platform/knowledge-base.int.test.ts` (roles, visibilidad, versiones y
disparadores, enlaces, búsqueda con comodines, ligas y aislamiento entre
empresas, bitácora y concurrencia).
