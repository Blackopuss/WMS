# Plataforma: mesa de ayuda (`platform/support`)

## Responsabilidad

Tickets de soporte de cada empresa (WMS-107, ADR 0098): la empresa abre y
sigue sus tickets desde Configuración › Tickets de soporte; el personal de la
plataforma los atiende desde la consola interna (`/interno/soporte`). No
conoce módulos.

## Servicios públicos (`index.ts`)

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Reglas | `states.ts` (pura) | Estados, prioridades y categorías con sus textos, `SUPPORT_TICKET_TRANSITIONS` (qué lado pasa de qué estado a cuál), `canTransition`, `formatTicketNumber` (`TK-0001`), `canDownloadAttachment` (solo `CLEAN`) |
| Empresa | `tickets.ts` | `createSupportTicket`, `replyToSupportTicket`, `closeSupportTicket`, `reopenSupportTicket`, `listCompanyTickets` (paginada en la base), `getCompanyTicket` (sin notas internas) |
| Consola | `console.ts` | `listTicketsForStaff` (todas las empresas, por prioridad y antigüedad), `getTicketForStaff`, `replyAsStaff` (respuesta o nota interna), `changeTicketStatus`, `changeTicketPriority`, `assignTicket`, `logTicketTime`, `countOpenTicketsByPriority`, `listTicketAssignees`, `searchTicketsForStaff` (búsqueda de la consola por número `TK-…` en todas las empresas o por asunto; WMS-111) |
| Avisos | `notices.ts` | `SUPPORT_NOTIFICATION_TYPES` (`support.ticket_answered`), registrado en `src/modules/registry/notifications.ts` |

## Permisos

- Empresa: `platform.support_ticket.read` y `.create`, solo titular y
  Administración. Una sesión de soporte nunca recibe `.read`
  (`SUPPORT_NEVER`) y una sesión de PIN no conserva ninguno.
- Personal: `console.ticket.read` y `console.ticket.manage` (ADMIN y
  SUPPORT). Cada servicio de la consola vuelve a llamar
  `assertStaffPermission`.

## Tablas

`support_ticket`, `support_ticket_message`, `support_ticket_time_entry` y
`support_ticket_attachment`, todas de empresa (en `TENANT_MODELS`). El
ticket no se borra y su estado sigue el disparador
`support_ticket_transition`; mensajes y tiempos son inmutables; de un
adjunto solo cambia `scanStatus`.

## Reglas para quien toque la mesa de ayuda

- Toda consulta del lado de la empresa pasa por `forOrganization` con la
  empresa de la sesión y filtra `internal: false`; el tipo que llega a la
  pantalla no tiene el campo `internal`.
- El personal escribe con `forOrganization(ticket.organizationId)`, con la
  empresa de la fila del ticket. Su evento de plataforma se escribe en la
  misma transacción con `platformAuditWriterOf(tx)` de `@/server`, que
  inserta en `platform_audit_event` con la lista fija de columnas y exige
  que el evento sea de la empresa de la transacción.
- Cada cambio bloquea el ticket (`lockRows(tx, "supportTicket", [id])`,
  `LOCKING_TRANSACTION`) y vuelve a leer su estado bajo el candado.
- Al personal solo se le muestra el nombre de quien reporta y si es
  titular, Administración o ya no tiene acceso; nunca correos ni el equipo.
- Los adjuntos usan el propósito `support_attachment`, marcado
  `withheldUntilScanned`: `createFileLink` y `openFileLink` responden «no
  existe» para cualquiera. Abrir las descargas exige un escáner y cambiar
  esa marca con su ADR.
- Un aviso nuevo de la mesa de ayuda nunca lleva el texto de los mensajes.

## Pruebas

`src/platform/support/states.test.ts` (transiciones contra el disparador,
números y descargas), `tests/platform/support-tickets.int.test.ts` (roles,
aislamiento entre empresas, sesión de soporte, notas internas, estados y
disparadores, personal por rol, adjuntos, bitácoras y concurrencia) y el
caso «support tickets (WMS-107)» de `policy.test.ts`.
