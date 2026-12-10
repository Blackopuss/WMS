# Plataforma: personal y consola interna (`platform/staff`)

## Responsabilidad

Quién del equipo de la plataforma usa la consola interna (`/interno`), con
qué rol y qué puede hacer cada rol (WMS-105, ADR 0096). Es la única
autoridad de permisos del personal: pantallas, navegación y servicios
preguntan aquí. No conoce módulos ni datos de negocio de las empresas.

Entrega base del «WMS Operations Center»; las siguientes (ficha completa,
mesa de ayuda, SLA, monitoreo, conocimiento y búsqueda, WMS-106 a WMS-111)
se apoyan en ella.

## Servicios públicos (`index.ts`)

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Matriz | `permissions.ts` (pura) | `STAFF_ROLES`, `STAFF_PERMISSIONS` (`console.*`), `STAFF_ROLE_PERMISSIONS`, `CRITICAL_STAFF_PERMISSIONS`, `staffRoleCan` (deniega por omisión), `STAFF_ROLE_LABELS` |
| Personal | `members.ts` | `getStaffMember`, `isPlatformStaff`, `staffMay`, `assertStaffPermission` (deja un evento `DENIED` al rechazar), `listStaff`, `listPlatformLog` |
| Pantallas | `guard.ts` | `requireStaff(permiso)`: sesión + dos pasos + fila activa + permiso; 404 a quien no pasa |
| Acciones críticas | `step-up.ts` | `confirmStaffAction`: rol y después `confirmIdentity` (contraseña y código en el mismo envío); un fallo deja `FAILED`, el límite de intentos avisa a `ALERT_EMAIL` |
| Línea de comandos | `command-line.ts` | `confirmStaffAtCommandLine` (contraseña y código de una cuenta `ADMIN` con el inicio de sesión de Better Auth; devuelve una confirmación de un solo uso que es una sesión de 5 minutos), `consumeStaffConfirmation` (dentro de la transacción de la operación: vuelve a leer el rol y borra esa sesión; si no puede, `StaffConfirmationExpired`) y `discardStaffConfirmation`. Lo usa `npm run mod-c1:derechos --personal` (ADR 0110, sección 14, punto 19) |
| Rastro | `trace.ts` | `requestTrace()`: identificador de correlación e IP de la petición |

La bitácora de plataforma se escribe y lee con `recordPlatformEvent`,
`recordPlatformEventSafely` y `listPlatformEvents` de `@/platform/audit`
(separada de `audit_event`, que es de cada empresa).

## Roles y permisos

| Permiso | ADMIN | SUPPORT | BILLING | VIEWER |
| --- | --- | --- | --- | --- |
| `console.dashboard.read` | sí | sí | sí | sí |
| `console.company.read` | sí | sí | sí | sí |
| `console.company.contact.read` | sí | — | sí | — |
| `console.company.config.read` | sí | sí | — | — |
| `console.company.history.read` | sí | sí | sí | — |
| `console.company.export` | sí | — | sí | — |
| `console.plan.manage` (crítica) | sí | — | sí | — |
| `console.payment.read` | sí | — | sí | — |
| `console.payment.record` (crítica) | sí | — | sí | — |
| `console.payment.reverse` (crítica) | sí | — | sí | — |
| `console.demo.read` | sí | — | sí | — |
| `console.demo.create` (crítica) | sí | — | sí | — |
| `console.support.enter` | sí | sí | — | — |
| `console.health.read` | sí | sí | — | sí |
| `console.audit.read` | sí | — | — | — |
| `console.staff.read` | sí | — | — | — |
| `console.ticket.read` | sí | sí | — | — |
| `console.ticket.manage` | sí | sí | — | — |
| `console.kb.read` | sí | sí | sí | sí |
| `console.kb.manage` | sí | sí | — | — |
| `console.sla.read` | sí | sí | sí | — |
| `console.sla.manage` (crítica) | sí | — | sí | — |

Los roles se asignan solo con `npm run staff -- add|role|remove` (en el
servidor `almacen staff …`); cada cambio queda en la bitácora de plataforma
con actor vacío (línea de comandos). Una fila sin rol es `VIEWER`.

## Tablas

`platform_staff` (con `role`) y `platform_audit_event` (solo agregar;
disparadores rechazan `UPDATE` y `DELETE`). Ninguna es de empresa: no están
en `TENANT_MODELS`; la empresa de un evento va en `eventOrganizationId`.
`staff_notice_preference` (WMS-112, ADR 0108) guarda si cada persona del
personal quiere los avisos de soporte por correo (apagado sin fila); la
escribe solo `setStaffNoticeEmail` de `platform/support`.

## Reglas para quien agregue algo a la consola

- Una pantalla nueva empieza con `requireStaff("console.<permiso>")` y, si va
  en la barra lateral, se agrega en `src/app/interno/layout.tsx` con el mismo
  permiso. La prueba «every page and action of /interno checks the staff
  permission» falla si falta la guarda.
- Un servicio nuevo de la consola recibe a quien pregunta y llama
  `assertStaffPermission` aunque la pantalla ya lo hizo.
- Un permiso nuevo se agrega a `STAFF_PERMISSIONS`, a la matriz y al ADR
  0096; una operación que mueva dinero, derechos o personal va en
  `CRITICAL_STAFF_PERMISSIONS` y su pantalla usa un envoltorio
  `…WithConfirmation`.
- Lo que hace el personal se registra con `recordPlatformEvent` dentro de
  la transacción de la operación; los rechazos y fallos, con
  `recordPlatformEventSafely`. Su frase va en `PLATFORM_ACTION_LABELS`.
- El personal no recibe la campana de la app (no es miembro de las
  empresas): sus avisos son derivados en la consola o correos que manda el
  worker, con preferencia por persona y apagados por omisión (WMS-112, ADR
  0108). Un aviso nuevo al personal revisa el rol vigente justo antes de
  mandarse.
- «Monitoreo» (`/interno/monitoreo`, WMS-109) usa `console.health.read`
  y su servicio vive en `platform/ops` (`getServerMonitoring`).
- `members.ts`, `guard.ts` y `step-up.ts` no usan al cargar valores de otras
  áreas de plataforma (hay ciclos de importación entre auth, notifications,
  authorization y tenancy).

## Pruebas

`src/platform/staff/permissions.test.ts` (matriz) y
`tests/platform/console-staff.int.test.ts` (servicios por rol, acceso de
soporte, bitácora inmutable y sin secretos, reautenticación con cuentas
reales, estados comerciales y paginación, y guardas de las pantallas).
