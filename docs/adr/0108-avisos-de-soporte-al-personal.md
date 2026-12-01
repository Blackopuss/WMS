# ADR 0108 — Avisos de la mesa de ayuda al personal

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-112 (pendientes de WMS-107
y WMS-108) · Usa ADR 0096 (roles del personal y bitácora de plataforma),
ADR 0098 (mesa de ayuda) y ADR 0099 (SLA y contratos de soporte)

## Contexto

La mesa de ayuda avisa a la empresa cuando el personal le contesta, pero el
personal no se entera de nada: no es miembro de las empresas, así que la
campana de la app no le llega, y la consola solo muestra conteos por
prioridad y de SLA en su Inicio. Un ticket nuevo, una respuesta de la
empresa o un SLA a punto de vencer solo se descubren entrando a la lista.

## Flujo operativo

1. **En la consola, sin hacer nada.** Quien tiene `console.ticket.read`
   (ADMIN y SUPPORT) ve junto a «Soporte», en la barra lateral, cuántos
   tickets esperan respuesta del personal, y en el Inicio de la consola la
   lista «Por atender»: tickets nuevos, tickets donde la empresa respondió y,
   si además tiene `console.sla.read`, tickets con SLA vencido o por vencer.
   Cada fila abre el ticket. Todo se deriva al consultar; no hay tabla de
   avisos leídos ni marcas guardadas: el aviso desaparece cuando el personal
   contesta, el ticket se cierra o el SLA deja de estar en riesgo.
2. **Por correo, si la persona lo pide.** En «Soporte › Avisos por correo»
   (`/interno/soporte/avisos`) cada persona del personal con
   `console.ticket.read` enciende o apaga el correo (apagado por omisión).
   El worker revisa cada minuto los tickets sin cerrar y, a quien lo tiene
   encendido, le manda un correo por cada hecho nuevo: ticket nuevo, la
   empresa respondió, SLA por vencer y SLA vencido.
3. **A quién.** Un ticket asignado avisa solo a su responsable; uno sin
   asignar, a todo el personal que puede verlo. Los tickets nuevos nunca
   tienen responsable, así que avisan a todos.

## Decisión

### Qué es «espera al personal» (una sola definición)

Un ticket sin cerrar espera al personal si su último mensaje público (no
nota interna) es de la empresa:

- **Nuevo**: no tiene ningún mensaje público del personal.
- **La empresa respondió**: tiene uno, y el mensaje público más reciente de
  la empresa es posterior al más reciente del personal.

Se calcula con una consulta de tickets sin cerrar (hasta `SLA_SCAN_MAX`,
2,000, en el orden de la lista) y una agrupación de sus mensajes públicos por
ticket y lado (`_max(createdAt)`), apoyada en un índice nuevo de
`support_ticket_message` (`ticketId, internal, side, createdAt`). La usan el
contador de la barra lateral, la lista del Inicio y la ronda del correo
(`awaitingStaff` de `src/platform/support/staff-notices.ts`). La consola
limita la lista y el contador a los tickets asignados a quien mira o sin
asignar.

### SLA

«Por vencer» y «Vencido» salen de `measureTickets` de `sla.ts`, la misma
medición de la lista y del Inicio (nunca se duplica). Se avisa por reloj:
primera respuesta y resolución, y **solo relojes que siguen corriendo**: un
ticket contestado tarde (primera respuesta vencida pero detenida) ya no
aparece como «SLA vencido» ni se avisa. En la consola, solo con
`console.sla.read`.

### Correo

- **Preferencia** (`staff_notice_preference`, de plataforma: persona del
  personal, `email`, quién y cuándo). Sin fila, apagado. Solo la escribe
  `setStaffNoticeEmail`, que pide `console.ticket.read` con
  `assertStaffPermission` y deja `console.notice_preference_changed` en la
  bitácora de plataforma en la misma transacción. La pantalla es una Server
  Action que toma a la persona de `requireStaff`; nunca del formulario.
- **Hechos** (`support_staff_notice`, de empresa, en `TENANT_MODELS`):
  ticket, tipo (`NEW`, `CLIENT_REPLY`, `SLA_AT_RISK`, `SLA_BREACHED`) y una
  llave única por ticket: `new`, `reply:<milisegundos del mensaje>`,
  `sla:<reloj>:at_risk` o `sla:<reloj>:breached`. **La llave única es lo que
  impide repetir el aviso del mismo ticket y estado**, también con dos rondas
  a la vez: la segunda choca con la llave y no crea nada. Un reloj que vuelve
  a quedar por vencer (después de una pausa) no se vuelve a avisar.
- **Correos** (`support_staff_email`, de empresa): uno por hecho y persona
  (único), `QUEUED → SENT | SKIPPED | FAILED`, con `claimToken`, intentos y
  siguiente intento, como los correos de alerta de accesos (ADR 0084). Se
  crean en la misma transacción que el hecho.
- **La ronda** (`runSupportStaffNoticeRound`, en el worker cada minuto,
  nunca dos vueltas a la vez en un proceso; dos procesos a la vez son
  seguros):
  1. Lee al personal que recibiría correo: fila de `platform_staff` sin
     `disabledAt`, rol con `console.ticket.read`, preferencia encendida,
     correo confirmado y dos pasos activos (sin ellos no entra a la
     consola). **Si nadie lo tiene encendido no hace nada más** (una
     consulta).
  2. Para «nuevo» y «la empresa respondió» lee solo los tickets sin
     cerrar con un mensaje de la empresa en las últimas 24 horas (filtrado
     en la consulta, con el índice nuevo); solo si alguien puede ver SLA
     (`console.sla.read`) lee además los tickets sin cerrar para medirlos.
     Cada lectura toma hasta 2,000 tickets; si se topa, deja
     `support.staff_notices_truncated` en el registro.
  3. Para no inundar al encender el correo, solo cuentan los hechos
     recientes: un ticket nuevo o una respuesta de la empresa de las últimas
     24 horas, y un SLA vencido cuyo vencimiento fue en las últimas 24 horas
     («por vencer» siempre es actual).
  4. Crea como mucho 100 hechos por vuelta (`STAFF_NOTICES_PER_ROUND`), cada
     uno en su transacción con sus correos.
  5. Manda como mucho 50 correos por vuelta (`STAFF_EMAILS_PER_ROUND`): cada
     uno se reclama con una actualización condicionada (solo uno de dos
     procesos lo manda) y **justo antes de mandar se revisa otra vez** que la
     persona siga siendo personal activo, con un rol que vea tickets (y SLA,
     si el hecho es de SLA), con la preferencia encendida y el correo
     confirmado y los dos pasos activos, que el ticket siga sin cerrar, que,
     si está asignado, sea suyo, y que **el hecho siga vigente**: un ticket
     nuevo o una respuesta que el personal ya contestó, o un SLA cuyo reloj
     ya se detuvo o cambió de estado, no se avisa. Si algo ya no aplica,
     queda `SKIPPED` con su motivo. Tres
     intentos (a 1 y 5 minutos); después `FAILED`.
- **Texto del correo** (`staffTicketNoticeEmail`): asunto y cuerpo con el
  número del ticket, la prioridad y el hecho, y el enlace a la ficha en la
  consola. **Nunca** el asunto ni el cuerpo del ticket, el nombre de la
  empresa, ni nombres o correos de quien reporta.
- **Limpieza**: la ronda de cuenta `platform.support_staff_notices_cleanup`
  borra correos terminados y hechos de más de 90 días.

### Roles

| | ADMIN | SUPPORT | BILLING | VIEWER |
| --- | --- | --- | --- | --- |
| Contador y lista «Por atender» | sí | sí | — | — |
| SLA en la lista | sí | sí | — | — |
| Correo (preferencia y envío) | sí | sí | — | — |

No hay permisos nuevos: todo cuelga de `console.ticket.read` (y
`console.sla.read` para el SLA). BILLING y VIEWER no reciben nada de
tickets: ni contador, ni lista, ni correo, ni pantalla de preferencia
(`requireStaff("console.ticket.read")` responde 404), y la ronda no los
cuenta aunque tengan una preferencia vieja encendida.

## Límites conocidos

- Si la empresa vuelve a escribir en un ticket que el personal nunca ha
  contestado, no hay un aviso nuevo: el ticket ya avisó como «nuevo» (llave
  `new`) y sigue en «Por atender». Solo después de una respuesta del
  personal cada mensaje nuevo de la empresa vuelve a avisar.
- La preferencia de correo no se borra al retirar a una persona del
  personal: si `staff add` o `staff role` la vuelve a dar de alta con un rol
  que ve tickets, su preferencia vieja (si la tenía encendida) vuelve a
  valer.
- Cada página de la consola, para quien ve tickets, lee hasta 2,000 ids de
  tickets sin cerrar y agrupa sus mensajes para el contador, y vuelve a
  leer a la persona del personal (`staffMay`) aunque el layout ya la tiene.

## Decisiones que el fundador puede cambiar

- El correo apagado por omisión y por persona.
- Asignado avisa solo al responsable; sin asignar, a todos.
- Un aviso por ticket, reloj y estado: no se repite aunque el reloj vuelva
  a quedar por vencer.
- Solo hechos de las últimas 24 horas al revisar (evita una ola de correos
  al encenderlo).
- Una vuelta por minuto, con topes de 100 hechos y 50 correos.
- La lista de la consola sin marcas de leído: se va sola al atender.
- Retención de 90 días.

## Consecuencias

- Migración solo de expansión: tres tablas y un índice. El código anterior no
  las lee.
- Cada página de la consola hace, para quien ve tickets, la lectura del
  contador (tickets sin cerrar de esa persona o sin asignar y una
  agrupación de sus mensajes).
- Pendiente: avisos dentro de la consola en tiempo real (hoy se ven al
  cargar la página), resumen diario, avisar al dejar de estar asignado.
