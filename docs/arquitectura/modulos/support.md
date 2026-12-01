# Plataforma: mesa de ayuda (`platform/support`)

## Responsabilidad

Tickets de soporte de cada empresa (WMS-107, ADR 0098): la empresa abre y
sigue sus tickets desde Configuración › Tickets de soporte; el personal de la
plataforma los atiende desde la consola interna (`/interno/soporte`). Desde
WMS-108 (ADR 0099) también mide el SLA de cada ticket en horario hábil con
plantillas (`/interno/soporte/sla`) y guarda el contrato de soporte de cada
empresa (pestaña «Soporte» de su ficha). Desde WMS-112 (ADR 0108) avisa al
personal: contador junto a «Soporte», lista «Por atender» en el Inicio de la
consola y, si cada persona lo pide en `/interno/soporte/avisos`, correos que
manda el worker. No conoce módulos.

## Servicios públicos (`index.ts`)

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Reglas | `states.ts` (pura) | Estados, prioridades y categorías con sus textos, `SUPPORT_TICKET_TRANSITIONS` (qué lado pasa de qué estado a cuál), `canTransition`, `formatTicketNumber` (`TK-0001`), `canDownloadAttachment` (solo `CLEAN`) |
| Empresa | `tickets.ts` | `createSupportTicket`, `replyToSupportTicket`, `closeSupportTicket`, `reopenSupportTicket`, `listCompanyTickets` (paginada en la base), `getCompanyTicket` (sin notas internas) |
| Consola | `console.ts` | `listTicketsForStaff` (todas las empresas, por prioridad y antigüedad), `getTicketForStaff`, `replyAsStaff` (respuesta o nota interna), `changeTicketStatus`, `changeTicketPriority`, `assignTicket`, `logTicketTime`, `countOpenTicketsByPriority`, `listTicketAssignees`, `searchTicketsForStaff` (búsqueda de la consola por número `TK-…` en todas las empresas o por asunto; WMS-111) |
| Tiempo hábil | `business-time.ts` (pura) | `addBusinessMinutes`, `businessMinutesBetween`, `zonedDateTimeToUtc`, `localDateOf`, `parseLocalDate`, `isValidTimeZone`, `statutoryHolidays` (fechas fijas y movibles del art. 74 de la LFT) |
| Reglas del SLA | `sla-rules.ts` (pura) | `ticketSla` (relojes de primera respuesta y resolución, con pausa en «Esperando al cliente» y «Resuelto»), `worstState`, `isBreached`, `isAtRisk`, `SLA_CLOCK_STATE_LABELS` |
| SLA y contratos | `sla.ts` | `listSlaTemplates`, `getSlaTemplate`, `saveSlaTemplateWithConfirmation`, `getCompanySupport` (contratos y horas del mes), `saveSupportContractWithConfirmation`; internos (sin salir en `index.ts`): los núcleos `saveSlaTemplate` y `saveSupportContract`, `measureTickets` y `summarize`. La consola agrega `countSlaAlerts` y el filtro `sla: "breached"` de `listTicketsForStaff` |
| Avisos | `notices.ts` | `SUPPORT_NOTIFICATION_TYPES` (`support.ticket_answered`), registrado en `src/modules/registry/notifications.ts` |
| Avisos al personal | `staff-notices.ts` | `countTicketsAwaitingStaff` (contador de la barra lateral), `listStaffTicketAlerts` (lista «Por atender» del Inicio de la consola), `getStaffNoticeEmail`/`setStaffNoticeEmail` (preferencia de correo), `runSupportStaffNoticeRound` (worker, cada minuto) y `purgeSupportStaffNotices` (ronda de cuenta); interno: `awaitingStaff` (WMS-112, ADR 0108) |

## Permisos

- Empresa: `platform.support_ticket.read` y `.create`, solo titular y
  Administración. Una sesión de soporte nunca recibe `.read`
  (`SUPPORT_NEVER`) y una sesión de PIN no conserva ninguno.
- Personal: `console.ticket.read` y `console.ticket.manage` (ADMIN y
  SUPPORT). Cada servicio de la consola vuelve a llamar
  `assertStaffPermission`.
- SLA: `console.sla.read` (ADMIN, SUPPORT y BILLING) y `console.sla.manage`
  (ADMIN y BILLING, crítico: contraseña y código). El estado del SLA en las
  pantallas de tickets se calcula solo si quien mira tiene además
  `console.sla.read`.

## Tablas

`support_ticket`, `support_ticket_message`, `support_ticket_time_entry`,
`support_ticket_attachment`, `support_ticket_status_change` y
`support_contract`, `support_staff_notice` y `support_staff_email`, de
empresa (en `TENANT_MODELS`), y `support_sla_template`, de plataforma.
`support_staff_notice` es un hecho avisado por correo (único por ticket y
llave: `new`, `reply:<ms>`, `sla:<reloj>:<estado>`) y `support_staff_email`
un correo por hecho y persona (`QUEUED → SENT | SKIPPED | FAILED`); se borran
a los 90 días. El historial de estados lo escriben
solo los disparadores `support_ticket_status_opened` y
`support_ticket_status_changed` y no cambia ni se borra; una plantilla no se
borra y solo una lleva `defaultKey = 1`; un contrato no se borra y no se
encima con otro de la misma empresa. El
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
- El SLA se deriva al consultar (no hay banderas guardadas): un ticket se
  mide con la plantilla del contrato vigente el día del calendario de la
  empresa en que se abrió; sin contrato, con la plantilla por omisión.
- Toda escritura de plantillas bloquea antes todas las plantillas
  (`SELECT … FOR UPDATE`); toda escritura de contratos bloquea la fila de la
  empresa y comprueba el encime bajo ese candado.
- «Espera al personal» tiene una sola definición (`awaitingStaff`: último
  mensaje público de la empresa, o ninguno público del personal) y la usan
  el contador, la lista del Inicio y la ronda de correo. El SLA de los avisos
  sale de `measureTickets`, nunca de un cálculo aparte.
- Un aviso al personal nunca lleva asunto, mensajes, nombre de la empresa
  ni de quien reporta: solo número, prioridad y el enlace a la consola. Se
  vuelve a revisar el rol, la preferencia, el correo confirmado, los dos
  pasos y que el hecho siga vigente justo antes de mandarlo; asignado avisa
  solo al responsable. Los avisos de SLA solo cuentan relojes que siguen
  corriendo.
- Una lista que filtre por SLA revisa como mucho `SLA_SCAN_MAX` (2,000)
  tickets sin cerrar y lo dice si hay más.
- Una plantilla solo se guarda si el horario alcanza todas sus metas dentro
  del rango que recorre el cálculo (`guaranteedBusinessMinutes`); si una
  plantilla guardada no alcanza, la medición de ese ticket da «No se puede
  calcular» (`unavailable: true`) y la pantalla sigue.
- Los envoltorios `…WithConfirmation` devuelven el error de su revisión
  previa sin llamar al núcleo; el núcleo corre solo después de confirmar.
- `support_sla_template` está en `REFERENCE_TABLES` de las pruebas: cada
  corrida borra las plantillas que no son la sembrada y le devuelve la marca
  de omisión.

## Pruebas

`src/platform/support/states.test.ts` (transiciones contra el disparador,
números y descargas), `tests/platform/support-tickets.int.test.ts` (roles,
aislamiento entre empresas, sesión de soporte, notas internas, estados y
disparadores, personal por rol, adjuntos, bitácoras y concurrencia) y el
caso «support tickets (WMS-107)» de `policy.test.ts`. SLA:
`business-time.test.ts` y `sla-rules.test.ts` (puras: horario, fines de
semana, festivos, cambio de horario, medianoche, pausas) y
`tests/platform/support-sla.int.test.ts` (permisos por rol del personal,
validación, plantilla por omisión y contratos con carreras, aislamiento
entre empresas, confirmación con contraseña y código, historial de estados
y medición). Avisos al personal:
`tests/platform/support-staff-notices.int.test.ts` (quién ve y recibe y quién
no, sin repetir, topes, rondas a la vez, cuentas que dejaron de ser personal,
tickets cerrados y limpieza).
