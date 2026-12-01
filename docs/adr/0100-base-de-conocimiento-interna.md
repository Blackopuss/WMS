# ADR 0100 — Base de conocimiento interna del personal

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-110 (entrega del «WMS
Operations Center») · Usa ADR 0096 (roles del personal y bitácora de
plataforma) y ADR 0098 (mesa de ayuda)

## Contexto

El personal de plataforma resuelve una y otra vez las mismas preguntas de
las empresas (cómo restablecer un PIN, por qué no se libera un pedido, qué
hacer con un adjunto en revisión). Hoy esas respuestas viven en la memoria
de cada persona o en tickets viejos. El fundador pidió una base de
conocimiento **solo interna**: artículos que el personal escribe, versiona y
liga a los tickets donde sirvieron. Las empresas no la ven.

## Flujo operativo

1. **Crear.** Quien tiene `console.kb.manage` entra a Consola › «Conocimiento»
   › «Nuevo artículo», escribe título, categoría y cuerpo, y elige «Guardar
   borrador» o «Guardar y publicar». El artículo recibe una clave estable
   hecha del título (`restablecer-el-pin-de-una-terminal`; si ya existe, se
   agrega `-2`, `-3`…). La clave no cambia nunca, aunque cambie el título.
2. **Borrador.** Un borrador se puede editar cuantas veces haga falta; cada
   guardado reemplaza el texto del borrador y no crea versión. Lo ve solo
   quien administra la base.
3. **Publicar.** Publicar un borrador crea la versión 1 con título,
   cuerpo, autor, fecha y motivo («Primera publicación» si no se escribe
   otro). Un borrador nunca tiene versiones (la base lo exige). Desde ahí
   lo ve todo el personal con `console.kb.read`.
4. **Editar un publicado.** Editar un artículo publicado **crea una versión
   nueva** de inmediato, con motivo del cambio obligatorio. No hay borrador
   de un publicado: lo que se guarda queda publicado.
5. **Historial.** La ficha muestra la versión vigente, la lista de versiones
   (número, autor, fecha, motivo) y, para cada una, las diferencias por
   renglón con la anterior.
6. **Archivar y restaurar.** Nada se borra. Archivar saca el artículo de la
   lista normal y de la búsqueda; restaurarlo lo devuelve publicado (si tiene
   versiones) o como borrador (si nunca se publicó).
7. **Ligar a un ticket.** En la ficha de un ticket de la consola
   (`/interno/soporte/[id]`), quien atiende tickets busca un artículo
   publicado y lo liga; la liga dice quién y cuándo. Desligar no borra:
   marca quién y cuándo la quitó, y el artículo se puede volver a ligar
   después. La empresa nunca ve artículos ni ligas. Un ticket cerrado no
   cambia (ADR 0098), así que tampoco se le ligan ni desligan artículos.

## Decisión

### Datos

Tablas **de plataforma** (sin `organizationId`, fuera de `TENANT_MODELS`):

- `kb_article`: clave única (`key`, 3 a 80 caracteres, minúsculas, dígitos y
  guiones), título vigente (3 a 160), categoría fija, estado (`DRAFT`,
  `PUBLISHED`, `ARCHIVED`), cuerpo vigente (`body`: el del borrador o una
  copia del de la última versión, para buscar en la base sin unir tablas),
  número de versiones (`versionCount`), quién lo creó y quién lo cambió por
  última vez, `createdAt`, `updatedAt`, `publishedAt` (primera publicación)
  y `archivedAt`. No se borra (disparador); la clave, el autor y la fecha de
  creación no cambian (disparador); `versionCount` solo sube. `revision`
  sube en cada cambio (disparador) y es la marca de lo que la persona tenía
  a la vista al editar.
- `kb_article_version`: artículo, número (único por artículo, desde 1),
  título, cuerpo, autor, fecha y motivo (1 a 300 caracteres). **Inmutable**
  (disparadores rechazan `UPDATE` y `DELETE`).

Tabla **de empresa** (en `TENANT_MODELS`):

- `support_ticket_article`: ticket (llave compuesta con la empresa),
  artículo, quién y cuándo la ligó, y quién y cuándo la desligó. Una sola
  liga activa por ticket y artículo: la columna `activeKey` vale el id del
  artículo mientras está activa y `NULL` al desligar, con índice único
  `(organizationId, ticketId, activeKey)`. No se borra; solo se desliga una
  vez y nada más cambia (disparador). La base exige coherencia entre
  `activeKey` y la marca de desligado (`CHECK`).

Categorías: Accesos y cuentas, Inventario, Compras, Producción, Calidad,
Plan y pagos, Integraciones (API y webhooks), Operación de la consola y
Otro.

### Formato del cuerpo

Texto plano con un formato mínimo propio, sin HTML:

- párrafos separados por un renglón vacío;
- listas: renglones que empiezan con `- ` (viñetas) o `1. ` (numeradas);
- enlaces internos: `[texto](/ruta)`, solo rutas de la aplicación
  (`isInternalHref`: empiezan con una sola `/`, sin esquema ni host).

`parseArticleBody` (`src/platform/knowledge/format.ts`, pura, con prueba)
convierte el texto en bloques y la pantalla los pinta con elementos de
React: **nunca** `dangerouslySetInnerHTML`. Cualquier etiqueta HTML se
muestra como texto. Al guardar, un enlace que no es interno se rechaza con
su mensaje; si alguno llegara a la base, se pinta como texto. Cuerpo de 1 a
20,000 caracteres.

### Permisos del personal

| Permiso | ADMIN | SUPPORT | BILLING | VIEWER |
| --- | --- | --- | --- | --- |
| `console.kb.read` | sí | sí | sí | sí |
| `console.kb.manage` | sí | sí | — | — |

- Con solo `console.kb.read` se ven los artículos **publicados** (lista,
  ficha, historial y diferencias). Borradores y archivados existen solo
  para quien tiene `console.kb.manage`; para los demás «no existen».
- `console.kb.manage` crea, edita, publica, archiva y restaura. No es
  crítico (no mueve dinero, derechos ni personal): no pide contraseña y
  código.
- Ligar y desligar en un ticket exige `console.ticket.manage` **y**
  `console.kb.read`; ver las ligas de un ticket, `console.ticket.read` y
  `console.kb.read`.
- Toda pantalla empieza con `requireStaff("console.kb.…")` y cada servicio
  vuelve a comprobar con `assertStaffPermission`, que deja el evento
  `DENIED`.
- Ninguna ruta de la empresa, de la API ni de una sesión de soporte lee
  estas tablas: la empresa no tiene acceso.

### Concurrencia

Cada cambio de un artículo corre en una transacción `READ COMMITTED` que
bloquea su fila (`SELECT … FOR UPDATE`) y vuelve a leer estado y número de
versiones bajo el candado: dos ediciones a la vez crean versiones 2 y 3, una
detrás de otra, nunca dos versiones 2 (además, índice único). Ligar y
desligar bloquean el ticket (`lockRows(tx, "supportTicket", [id])`) y
vuelven a leer la liga activa: dos ligas a la vez dejan una sola, la segunda
responde «ya estaba ligado». La clave nueva se decide con la unicidad de la
base; ante un choque se prueba el siguiente sufijo.

Ningún guardado pisa a otro sin aviso: el formulario manda la `revision`
con la que se abrió (borrador, publicación o versión nueva) y, si bajo el
candado ya es otra, se responde «Alguien cambió este artículo mientras lo
editabas» sin escribir; la pantalla se vuelve a pintar con lo que quedó.
Publicar algo que ya está publicado solo es «ya estaba» si el texto enviado
es igual al publicado; si difiere, se responde lo mismo y no se descarta
nada en silencio. Lo que llega igual a lo guardado es «sin cambios».

Que el artículo siga publicado se revisa justo antes de abrir la transacción
del ticket (el cliente de empresa no lee tablas de plataforma). Si alguien
lo archiva en ese instante, la liga queda hecha con un artículo archivado:
se ve marcado «Archivado» y se puede desligar. Riesgo aceptado.

Quien no tiene `console.kb.manage` no ve en la ficha del ticket las ligas
a artículos archivados (ni sus títulos); quien administra las ve marcadas.

`isInternalHref` (compartida con los avisos y la búsqueda) rechaza además
segmentos `.` y `..` y las barras codificadas `%2F` y `%5C` (cualquier
mayúscula), que un navegador podría convertir en otro host. Los enlaces de
un artículo no se precargan (`prefetch={false}`).

### Búsqueda

`searchArticles(viewerUserId, texto, tope)` (con `console.kb.read`) busca en
la base, sin distinguir mayúsculas ni acentos (intercalación de la tabla),
cada palabra del texto (hasta 6, 100 caracteres) en título, clave o cuerpo,
escapando `%`, `_` y `\`; solo artículos publicados, los cambiados más
recientemente primero, tope de 1 a 20. La usa la ficha del ticket para
ligar y la usará la búsqueda de la consola (WMS-111). La lista de la
pantalla usa las mismas condiciones, con filtros de categoría y estado y
paginada en la base (25 por página, orden estable terminado en `id`).

### Diferencias

`diffLines(antes, después)` (`diff.ts`, pura, con prueba) compara por
renglón con la subsecuencia común más larga y marca cada renglón igual,
quitado o agregado. Hasta 2,000 renglones por lado; si pasa, se muestran
las dos versiones completas sin comparar.

### Bitácora de plataforma

En la misma transacción de cada operación (`recordPlatformEvent`):
`console.kb_article_created`, `console.kb_draft_saved`,
`console.kb_article_published`, `console.kb_article_edited` (versión nueva),
`console.kb_article_archived`, `console.kb_article_restored`,
`console.ticket_article_linked` y `console.ticket_article_unlinked`. Llevan
la clave y el número de versión; **nunca el cuerpo**. Las de ligas llevan la
empresa del ticket y se escriben con `platformAuditWriterOf(tx)`.

### Lo que no debe contener un artículo

Los artículos son para cualquier persona del personal (también Cobranza y
Consulta). **No deben contener secretos (contraseñas, llaves, tokens) ni
datos personales de clientes** (nombres, correos, teléfonos, datos de una
empresa concreta). La pantalla de edición lo dice en una línea. No se
intenta detectarlo automáticamente: cualquier detector daría falsos
positivos y falsos negativos y haría creer que el texto ya se revisó. Si
algo así se publica, se edita (versión nueva) y se avisa al fundador: la
versión anterior queda en el historial, que es inmutable.

## Decisiones que el fundador puede cambiar

- Quien solo lee (Cobranza, Consulta) ve solo publicados.
- Todo el personal lee la base; solo Administración y Soporte escriben.
- Editar un publicado crea versión de inmediato (sin borrador intermedio).
- El motivo es obligatorio al editar un publicado y opcional al publicar.
- Archivar es reversible (restaurar).
- Solo se ligan artículos publicados; a un ticket cerrado no se le ligan ni
  desligan artículos.
- Categorías fijas (lista de arriba).
- El historial es inmutable aunque una versión vieja tenga algo que no
  debía: borrarlo exigiría una decisión y un paso propio.

## Consecuencias

- Migración de expansión (`20261201140000_wms110_knowledge_base`): tablas
  nuevas que el código anterior no lee; `volver` es seguro.
- Sin cambios en el aviso de privacidad: los artículos no deben llevar datos
  personales y la empresa no los ve.

## Fuera de esta entrega

- Adjuntos e imágenes en artículos.
- Búsqueda de la consola (WMS-111, usa `searchArticles`).
- Artículos visibles para las empresas (centro de ayuda público).
- Etiquetas libres, artículos relacionados, valoraciones.
