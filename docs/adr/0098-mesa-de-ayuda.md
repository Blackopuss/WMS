# ADR 0098 — Mesa de ayuda (tickets de soporte)

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-107 (tercera entrega del
«WMS Operations Center») · Usa ADR 0096 (roles del personal y bitácora de
plataforma), ADR 0097 (ficha de empresa en la consola), ADR 0029 (acceso de
soporte), ADR 0057 (avisos), ADR 0014 y 0070 (archivos privados) y ADR 0006
(bitácora de empresa)

## Contexto

Hoy una empresa pide ayuda escribiendo a `CONTACT_EMAIL` y, si hace falta,
abriendo el acceso de soporte por 24 horas (ADR 0029). No queda registro de
qué se pidió, quién lo atendió, cuánto tardó ni qué se respondió. El
fundador pidió una mesa de ayuda dentro del centro de operaciones que
respete lo ya decidido para el soporte: el personal no consulta directorios
de usuarios ni datos personales que no necesita (WMS-105.1) y la identidad
de quien reporta llega con el ticket.

## Flujo operativo

1. **La empresa abre un ticket.** El titular o la Administración entran a
   Configuración › «Tickets de soporte» › «Nuevo ticket», escriben asunto, categoría,
   prioridad y lo que pasa, y pueden adjuntar hasta tres imágenes. El ticket
   nace «Abierto» con número `TK-0001` (consecutivo por empresa).
2. **El personal lo ve en la consola.** `/interno/soporte` lista los tickets
   de todas las empresas, primero los de prioridad más alta y, dentro de cada
   prioridad, los más antiguos. Inicio muestra cuántos hay abiertos por
   prioridad.
3. **El personal atiende.** En la ficha del ticket responde (la empresa lo
   ve), deja notas internas (la empresa nunca las ve), cambia el estado o la
   prioridad, se lo asigna o se lo asigna a otra persona del personal que
   también atiende tickets, y registra el tiempo que le dedicó.
4. **La empresa sigue el hilo.** Recibe un aviso en la campana cuando el
   personal responde o cambia el estado a «Esperando al cliente», «Resuelto»
   o «Cerrado». Contesta en el mismo ticket; si estaba «Esperando al
   cliente», su respuesta lo pasa a «En progreso».
5. **Cierre.** El personal lo marca «Resuelto». La empresa puede reabrirlo
   («En progreso») o cerrarlo. «Cerrado» es final: un problema nuevo es un
   ticket nuevo. La empresa puede cerrar su ticket en cualquier momento.

## Decisión

### Datos

Tablas de empresa (`organizationId`, llaves compuestas, en `TENANT_MODELS`):

- `support_ticket`: número por empresa, asunto (3 a 120 caracteres),
  categoría (`ACCESS`, `INVENTORY`, `PURCHASING`, `PRODUCTION`, `QUALITY`,
  `BILLING`, `OTHER`: Accesos y cuentas, Inventario, Compras, Producción,
  Calidad, Plan y pagos, Otro), prioridad (`P1` a `P4`), estado, quién lo
  abrió, a quién del personal está asignado, `createdAt`, `updatedAt`,
  `firstStaffResponseAt` (primera respuesta visible del personal; se escribe
  una vez), `resolvedAt` (la última vez que quedó «Resuelto»; se limpia al
  reabrir) y `closedAt`. No se borra.
- `support_ticket_message`: autor, lado (`CLIENT` o `STAFF`), `internal`
  (solo el personal escribe notas internas: `CHECK`), texto de 1 a 5,000
  caracteres. Inmutable (disparadores rechazan `UPDATE` y `DELETE`).
- `support_ticket_time_entry`: quién del personal, minutos (1 a 1,440) y una
  nota de hasta 200 caracteres. Inmutable.
- `support_ticket_attachment`: ticket, mensaje, archivo (`stored_file`,
  único) y `scanStatus` (`PENDING`, `CLEAN`, `INFECTED`, `FAILED`). Solo
  cambia `scanStatus`; no se borra.

Los datos guardados por la base: número desde 1, textos no vacíos, nota
interna solo del personal, minutos en rango, fechas coherentes con el estado
y transiciones por disparador.

### Estados

| Estado | Texto | Quién lo pone |
| --- | --- | --- |
| `OPEN` | Abierto | Al crear |
| `IN_REVIEW` | En revisión | Personal |
| `IN_PROGRESS` | En progreso | Personal; la empresa al responder a «Esperando al cliente» o al reabrir |
| `WAITING_CUSTOMER` | Esperando al cliente | Personal |
| `RESOLVED` | Resuelto | Personal |
| `CLOSED` | Cerrado | Personal o la empresa; final |

`SUPPORT_TICKET_TRANSITIONS` (`src/platform/support/states.ts`, pura, con
prueba unitaria) dice qué lado puede pasar de qué estado a cuál; el
disparador `support_ticket_transition` repite la unión de los dos lados:
nada vuelve a «Abierto» y nada sale de «Cerrado». Cambiar una exige
cambiar la otra (migración nueva).

### Permisos

Empresa (matriz y catálogo):

- `platform.support_ticket.read` y `platform.support_ticket.create`: **solo
  titular y Administración**. Ni Gerencia, ni Consulta, ni el piso.
- Una sesión de soporte (personal dentro de la empresa con la ventana del
  titular, ADR 0029) **nunca** recibe `platform.support_ticket.read`
  (`SUPPORT_NEVER`): el personal lee tickets solo desde la consola, con su
  permiso y su bitácora. `.create` no es de lectura, así que soporte no lo
  recibe de todos modos.
- Una sesión de PIN en una terminal compartida no conserva ninguno de los
  dos (son `platform.*` fuera de `TERMINAL_PLATFORM_KEEP`).
- Con el plan vencido se puede abrir y contestar tickets: es justo cuando
  más se necesita ayuda (los permisos `platform.*` no dependen de módulos).

Personal (`src/platform/staff/permissions.ts`):

| Permiso | ADMIN | SUPPORT | BILLING | VIEWER |
| --- | --- | --- | --- | --- |
| `console.ticket.read` | sí | sí | — | — |
| `console.ticket.manage` | sí | sí | — | — |

`console.ticket.manage` permite responder, dejar notas internas, cambiar
estado y prioridad, asignar (a sí mismo o a otra persona del personal que
también tenga `console.ticket.manage`) y registrar tiempo. Ninguna de esas
acciones mueve dinero, derechos ni personal: no piden contraseña y código.

### Comprobación

- Pantallas de la empresa: `getAccess()` + `access.can(...)`; acciones con la
  empresa y la persona de `requireOrganizationContext()`; los servicios
  (`src/platform/support/tickets.ts`) vuelven a llamar `assertAllowed`.
  Buscar un ticket siempre filtra por la empresa de la sesión: el id de un
  ticket de otra empresa «no existe».
- Pantallas de la consola: `requireStaff("console.ticket.read")`; servicios
  (`src/platform/support/console.ts`) con `assertStaffPermission`, que deja
  el evento `DENIED`. El personal escribe en las tablas de una empresa sin
  membresía con `forOrganization(ticket.organizationId)`, tomando la empresa
  de la fila del ticket, nunca del formulario. El evento de plataforma va
  en la misma transacción con `platformAuditWriterOf(tx)` de `@/server`
  (nuevo): el cliente de empresa no deja escribir tablas que no son de
  empresa, así que esa función inserta en `platform_audit_event` con una
  lista fija de columnas y parámetros, y rechaza un evento de otra empresa.
- Cada cambio corre en `LOCKING_TRANSACTION`, bloquea el ticket con
  `lockRows(tx, "supportTicket", [id])` y vuelve a leer el estado bajo el
  candado: dos respuestas o dos cambios de estado a la vez se aplican uno
  tras otro y el segundo decide con lo que dejó el primero.
- El número `TK-0001` se calcula dentro de la transacción y la unicidad
  `(organizationId, number)` decide: ante un choque se repite (hasta cinco
  veces), como las incidencias.

### Notas internas

Se excluyen en el servidor: la consulta del lado de la empresa filtra
`internal: false` y el tipo que recibe la pantalla de la empresa no tiene
el campo `internal`. Los adjuntos que lista la empresa salen solo de
mensajes visibles (el personal no adjunta archivos en esta entrega, así que
hoy ninguna nota interna tiene adjuntos; la regla se prueba igual).

### Quién reporta, para el personal

El personal ve **solo** el nombre de quien abrió el ticket (y de quien
escribió cada mensaje de la empresa) y si hoy es titular, Administración o
ya no tiene acceso. Nunca el correo, nunca el equipo de la empresa
(WMS-105.1). Para escribirle al titular se sigue necesitando
`console.company.contact.read` en la ficha de la empresa.

### Adjuntos

- Propósito de archivo `support_attachment`: escribe
  `platform.support_ticket.create`, lee `platform.support_ticket.read`, solo
  imágenes `.jpg`, `.jpeg`, `.png` o `.webp` de hasta 5 MB, revisadas por su
  contenido y reconstruidas sin metadatos (`storeFile`, ADR 0063); hasta 3
  por mensaje y 10 MB en total (el cuerpo de una Server Action admite
  11 MB). Cuentan contra el espacio del plan (`file_storage_kib`).
- **No hay antivirus instalado.** Todo adjunto nace `PENDING` y **nadie lo
  puede descargar**: no se crea enlace y la pantalla dice «En revisión de
  seguridad: todavía no se puede descargar». `canDownloadAttachment` solo
  responde verdadero para `CLEAN`. Las descargas se abren cuando exista un
  escáner y una decisión del fundador (WMS-109 o un paso propio); hasta
  entonces la imagen solo queda guardada como evidencia.
- El personal solo escribe texto en esta entrega.
- Si un adjunto se rechaza (tipo, tamaño, espacio), no se guarda nada; si
  falla el guardado del ticket o la respuesta después de subir, se borran
  los archivos subidos.

### Límites

- Hasta 20 tickets sin cerrar por empresa (lo que pase de ahí se rechaza
  pidiendo cerrar alguno o escribir a contacto).
- Hasta 200 mensajes por ticket.

### Avisos

Tipo `support.ticket_answered` («Respuestas de soporte», del núcleo, por
omisión encendido) a quien tiene `platform.support_ticket.read` en la
empresa (titular y Administración, quien abrió el ticket incluido), cuando
el personal responde o pasa el ticket a «Esperando al cliente», «Resuelto» o
«Cerrado». Nunca lleva el texto de la respuesta, solo el número y el asunto.
Una nota interna, la prioridad, la asignación y el tiempo no avisan.

### Bitácoras

- Empresa (`audit_event`): `support_ticket.created`, `.replied`, `.closed`
  y `.reopened`, con el número del ticket; nunca el texto.
- Plataforma (`platform_audit_event`), en la transacción de la operación:
  `console.ticket_replied`, `console.ticket_internal_note`,
  `console.ticket_status_changed`, `console.ticket_priority_changed`,
  `console.ticket_assigned` y `console.ticket_time_logged`, con la empresa
  del ticket; nunca el texto del mensaje.

### Fuera de esta entrega

- SLA (WMS-108): solo se guardan las fechas que hará falta medir
  (`createdAt`, `firstStaffResponseAt`, `resolvedAt`, `closedAt`).
- Adjuntos del personal, escáner antimalware y descarga de adjuntos.
- Avisos al personal (por correo o en la consola) cuando llega un ticket.
- Buscar tickets desde la búsqueda de la consola (WMS-111).

## Decisiones que el fundador puede cambiar

- Solo titular y Administración abren y leen tickets (alternativa: Gerencia
  también lee).
- La empresa elige la prioridad; el personal puede cambiarla.
- Se abren tickets con el plan vencido.
- La empresa puede cerrar su ticket aunque el personal no lo haya resuelto.
- Responder a un ticket «Resuelto» lo reabre.
- Topes: 20 tickets abiertos por empresa, 200 mensajes por ticket, 3
  imágenes por mensaje.
- El aviso no lleva el texto de la respuesta.
- SUPPORT y ADMIN atienden tickets; BILLING no (alternativa: categoría «Plan
  y pagos» para BILLING).

## Consecuencias

- Volver a la versión anterior (`volver`) es seguro: las tablas son nuevas y
  el código anterior no las lee.
- El aviso de privacidad menciona los tickets (versión `2026-12-01`): todas
  las cuentas aceptan de nuevo.

## Revisión independiente

Veredicto «unir», sin críticos ni mayores. Seis menores:

1. Una nota interna, cambiar la prioridad o asignar movían la «Última
   actualización» que ve la empresa: ahora la empresa ve la fecha más
   reciente entre la creación, el último mensaje que puede leer, la
   resolución y el cierre.
2. El tope de 200 mensajes contaba las notas internas: del lado de la
   empresa solo cuenta los mensajes que ella ve.
3. Asignar revisaba si la persona elegida atiende tickets antes de revisar a
   quien asigna: ahora primero se rechaza a quien no puede asignar, sin
   revelar nada.
4. `platformAuditWriterOf` (SQL parametrizado, solo para la empresa de la
   transacción) queda acotado por una prueba que falla si otro archivo de
   `src` lo usa.
5. Un adjunto que nunca se ligó a un ticket se borra a las 24 horas y
   devuelve su espacio (ronda `platform.photo_orphans_cleanup`,
   `purgeOrphanSupportAttachments`).
6. Riesgo aceptado: el tope de 20 tickets abiertos se cuenta sin candado; dos
   envíos a la vez pueden dejar 21. Es un tope de uso, no de seguridad.

También se quitaron los comentarios que se habían agregado en
`scripts/verify-a11y.mjs` y `scripts/verify-ui.mjs`.

