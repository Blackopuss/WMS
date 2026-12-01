# ADR 0096 — Roles del personal de plataforma y bitácora de plataforma

Fecha: 2026-11-30 · Estado: aceptada · Paso: WMS-105 (primera entrega del
«WMS Operations Center») · Cambia ADR 0009 (personal de plataforma y
consola interna) · Usa ADR 0006 (bitácora), ADR 0027 (pagos manuales),
ADR 0029 (acceso de soporte), ADR 0089 (empresa de demostración), ADR 0090
(`confirmIdentity`) y PLT-06 (límite de intentos)

## Contexto

La consola interna (`/interno`, ADR 0009) tiene un solo nivel: cualquier
fila activa de `platform_staff` con dos pasos puede asignar planes,
registrar y anular pagos, crear demostraciones y entrar como soporte. Los
servicios solo preguntan `isPlatformStaff`. No hay registro de qué hace el
personal fuera de la bitácora de cada empresa, ni de qué empresa abrió quién
(pendiente del ADR 0009), y las acciones que mueven dinero o derechos no
piden volver a confirmar la identidad.

El fundador pidió convertir `/interno` en un centro de operaciones que
pueda crecer de una persona a un equipo «sin comprometer los datos de los
clientes». Esta entrega es la base: roles, permisos, bitácora de plataforma,
reautenticación en acciones críticas, navegación lateral e Inicio con datos
reales. Las siguientes entregas (WMS-106 a WMS-111) se apoyan en ella.

Arquitectura real que se respeta: una sola instalación y una sola base para
todas las empresas, separadas por `organization_id`. No hay instancias por
cliente; «estado» de una empresa es su estado comercial (plan vigente, por
vencer, vencido, sin plan, demostración, soporte abierto) y la salud es de
la instalación compartida (`checkHealth`).

## Decisión

### Roles

`platform_staff.role` (enum `PlatformStaffRole`): `ADMIN`, `SUPPORT`,
`BILLING`, `VIEWER`. **Por omisión `VIEWER`** (mínimo privilegio): una fila
nueva sin rol no puede escribir nada. La migración pone `ADMIN` a las filas
que ya existían (hoy solo el fundador), para no quitarle lo que ya hacía.

Los roles se asignan **solo por línea de comandos**
(`npm run staff -- add <correo> <rol>`, `role <correo> <rol>`, `remove`;
en el servidor `almacen staff …`): quien lo corre ya tiene acceso a la base.
No hay pantalla ni Server Action que cambie roles, así que nadie puede
elevarse desde la aplicación. Cada alta, cambio de rol y retiro deja un
evento en la bitácora de plataforma con actor `NULL` (línea de comandos).

### Permisos (matriz única)

Viven en `src/platform/staff/permissions.ts` (pura, con prueba unitaria) y
en ningún otro lugar. Espacio de nombres propio `console.*`, que no se
cruza con los permisos de empresa (la prueba lo comprueba).

| Permiso | Qué permite | ADMIN | SUPPORT | BILLING | VIEWER |
| --- | --- | --- | --- | --- | --- |
| `console.dashboard.read` | Inicio de la consola | sí | sí | sí | sí |
| `console.company.read` | Empresas: nombre, estado comercial, plan, módulos, cupos y vigencia | sí | sí | sí | sí |
| `console.company.contact.read` | Nombre y correo del titular (y buscar por correo) | sí | — | sí | — |
| `console.plan.manage` | Asignar plan y módulos (**crítica**) | sí | — | sí | — |
| `console.payment.read` | Ver pagos SPEI | sí | — | sí | — |
| `console.payment.record` | Registrar pago (**crítica**) | sí | — | sí | — |
| `console.payment.reverse` | Anular pago (**crítica**) | sí | — | sí | — |
| `console.demo.read` | Ver demostraciones | sí | — | sí | — |
| `console.demo.create` | Crear demostración (**crítica**, desde WMS-105.2) | sí | — | sí | — |
| `console.support.enter` | Entrar como soporte (ventana del titular) | sí | sí | — | — |
| `console.health.read` | Salud de la instalación | sí | sí | — | sí |
| `console.audit.read` | Bitácora de plataforma | sí | — | — | — |
| `console.staff.read` | Lista del personal y sus roles | sí | — | — | — |

- `VIEWER` recibe **solo** lo que la tabla le da; no hereda nada por ser
  personal.
- `SUPPORT` no ve el correo del titular ni pagos (lo pidió el fundador: el
  soporte no consulta directorios ni datos personales que no necesita; la
  identidad del reportante llegará con el ticket, WMS-107).
- `BILLING` no entra como soporte ni ve la salud.
- Las cifras de la empresa que ve todo el personal (cupos usados, número de
  personas activas) son conteos, no listas de personas.

### Comprobación en el servidor

- Pantallas: `requireStaff(permiso)` (sesión + dos pasos activos + fila
  activa + permiso). Quien no es personal recibe 404, como antes; quien es
  personal sin el permiso también recibe 404 y queda un evento `DENIED`.
- Servicios: `staffMay(userId, permiso)` o `assertStaffPermission(...)` de
  `@/platform/staff`, que leen el rol de la base en cada llamada (un cambio
  de rol vale en la siguiente petición). Todo servicio de la consola lo
  vuelve a comprobar aunque la pantalla ya lo hizo; los que solo leían sin
  comprobar (`listCompaniesForStaff`, `getCompanyPlan`,
  `listManualPayments`, `listOpenSupportAccess`) ahora reciben a quien
  pregunta y comprueban.
- El acceso de soporte (ADR 0029) exige `console.support.enter` al entrar
  **y en cada petición** (`supportWindowFor`): si a alguien le quitan el
  rol, sale en la siguiente petición aunque la ventana siga abierta.
- La navegación solo pinta lo que el servidor dice que la persona puede
  ver; el navegador nunca decide.

### Acciones críticas: reautenticación

Asignar plan, registrar pago y anular pago piden **contraseña y código de
dos pasos en el mismo envío** (`confirmStaffAction`, que usa
`confirmIdentity` de ADR 0090): límite de intentos por persona
(`reserveAttempt` antes de verificar), un código de la app sirve una sola
vez y un código de recuperación se gasta. La autorización dura **ese único
envío** (no se guarda ninguna «ventana» de reautenticación): es la forma
más estricta de «reautenticación reciente con expiración». Consecuencia
aceptada: dos acciones críticas seguidas necesitan dos códigos distintos.

Antes de pedir la confirmación se valida todo lo que rechaza sin escribir
(formulario, módulos y dependencias, aviso de trabajo a medias, empresa de
demostración, motivo de anulación): un error de captura no le cuesta un
código a la persona.

Los servicios núcleo (`provisionCompany`, `recordManualPayment`,
`reverseManualPayment`) siguen exportados para pruebas y scripts de
desarrollo, con su permiso comprobado; las pantallas solo pueden usar los
envoltorios `…WithConfirmation`. Una prueba revisa que ningún archivo de
`src/app` importe los núcleos.

Cambiar permisos y modificar personal ocurre solo por línea de comandos,
fuera del alcance de una sesión web.

Resultado de cada confirmación: un fallo queda como evento `FAILED`
(`console.step_up_failed`, con el campo que falló, nunca lo escrito); si
llega al límite de intentos, además se avisa por correo a `ALERT_EMAIL`
(operaciones) **una vez por bloqueo** (evento `console.step_up_locked`). El
éxito queda en el evento de la acción misma. Un mismo rechazo de permiso
(persona, tipo, permiso y empresa) se registra una vez cada 10 minutos,
para que nadie del personal pueda enterrar la bitácora con intentos.

### Bitácora de plataforma

Tabla nueva `platform_audit_event`, **separada** de `audit_event` (que es
de cada empresa y la ve el cliente):

- Quién (`actorUserId`, `NULL` = línea de comandos o sistema; sin llave
  foránea: el historial sobrevive a las cuentas), con qué rol
  (`actorRole`), qué (`action`), resultado (`SUCCESS`, `DENIED`,
  `FAILED`), recurso (`targetType`, `targetId`), empresa relacionada
  (`eventOrganizationId`, nombre distinto a propósito, como en
  `security_event`: no es una tabla de empresa y no entra a
  `TENANT_MODELS`), motivo, identificador de correlación de la petición,
  metadatos depurados con `sanitizeMetadata` (nunca contraseñas, códigos,
  tokens ni secretos) e IP.
- **Solo agregar:** disparadores rechazan `UPDATE` y `DELETE` para todos
  los usuarios, la aplicación incluida. No hay purga. Entra en el respaldo
  diario de la base como el resto.
- Se escribe con `recordPlatformEvent(cliente, …)`: dentro de la
  transacción de la operación cuando la hay (cambio y registro existen
  juntos) y fuera, en su propia escritura, para los rechazos y fallos (que
  no deben revertirse con la operación).
- Se registran: abrir la ficha de una empresa (`console.company.viewed`),
  asignar plan, registrar y anular pago, crear demostración, entrar como
  soporte, rechazos de permiso, fallos de reautenticación y cambios de
  personal por línea de comandos.
- La lee solo `console.audit.read` en `/interno/bitacora`, paginada en la
  base y filtrable por resultado.

La bitácora de cada empresa sigue recibiendo lo que el cliente debe ver
(`plan.provisioned`, pagos, `support.entered`): no se mueve nada.

### Navegación e Inicio

- Barra lateral (escritorio) y menú desplegable (teléfono) con Inicio,
  Empresas, Demostraciones, Bitácora y Personal, cada una con su permiso.
  Soporte, Monitoreo y Conocimiento **no aparecen** hasta que exista su
  entrega (regla del proyecto: una sección aparece cuando su paso está
  implementado).
- `/interno` pasa a ser Inicio; la lista de empresas se mueve a
  `/interno/empresas` (las fichas ya vivían ahí).
- Inicio cuenta en la base, sin datos inventados: empresas con plan
  vigente, en demostración, por vencer (15 días, `RENEWAL_NOTICE_DAYS`),
  vencidas, sin plan y con soporte abierto; cada número abre la lista de
  empresas con ese filtro (`?estado=`), que usa **la misma condición**
  (`companyStateWhere`). La salud de la instalación sale de `checkHealth`
  con la hora de la consulta; sin respaldo configurado dice «Sin
  configurar», no «Correcto».
- La lista de empresas se pagina en la base (`?pagina=`), con orden estable
  terminado en `id`.

## Consecuencias

- Un rol con menos permisos que antes no rompe nada: las pantallas sin el
  permiso responden 404 y los servicios rechazan.
- Las pruebas que crean personal ponen `role: "ADMIN"` explícito.
- `requirePlatformStaff()` se conserva (pantallas de demostraciones) y
  ahora exige el permiso de la pantalla.
- Volver a la versión anterior (`volver`) es seguro: la columna nueva tiene
  valor por omisión y la tabla nueva no la usa el código anterior.

## Pendiente (otras entregas o decisiones)

- Pantalla para administrar personal con reautenticación (hoy solo por
  línea de comandos, a propósito).
- Copia inmutable fuera de la base (por ejemplo S3 Object Lock) y cadena de
  huellas contra alteraciones con acceso directo a la base: hoy los
  disparadores protegen contra la aplicación, no contra quien administra
  MySQL. Se evalúa con costos en WMS-109.
- Aviso al titular cuando el personal cambie su plan (pendiente desde
  ADR 0009).
- Tickets, SLA, monitoreo, conocimiento y búsqueda: WMS-106 a WMS-111.

## Cambios posteriores (2026-12-01)

- **WMS-105.1:** una sesión de soporte nunca recibe `platform.team.read`,
  `platform.session.read`, `platform.audit.read`, `platform.terminal.read`,
  `platform.billing.read` ni `inventory.worker_performance.read`, aunque su
  sujeto lleve otro rol (`SUPPORT_NEVER` en `policy.ts`), y el servicio del
  directorio (`listTeamMembers`) exige `platform.team.read`.
- **WMS-105.2:** crear una demostración es crítica: contraseña y código en
  el mismo envío con `createDemoCompanyWithConfirmation`; lo que se rechaza
  sin escribir se revisa antes de gastar el código.
- **WMS-105.3:** el identificador de correlación sale de la cabecera
  `x-wms-request-id`, que `src/proxy.ts` pone en cada petición.
- **WMS-107 (ADR 0098):** permisos nuevos `console.ticket.read` y
  `console.ticket.manage` para ADMIN y SUPPORT (mesa de ayuda); no son
  críticos (no mueven dinero, derechos ni personal). La sección «Soporte»
  de la barra lateral y el bloque de tickets de Inicio aparecen con
  `console.ticket.read`.
- **WMS-110 (ADR 0100):** permisos nuevos `console.kb.read` (los cuatro
  roles) y `console.kb.manage` (ADMIN y SUPPORT) para la base de
  conocimiento interna; no son críticos. La sección «Conocimiento» de la
  barra lateral aparece con `console.kb.read`. VIEWER sigue sin escribir
  nada: su único permiso nuevo es de lectura.
- **WMS-108 (ADR 0099):** permisos nuevos `console.sla.read` (ADMIN, SUPPORT
  y BILLING) y `console.sla.manage` (ADMIN y BILLING, **crítico**: crear o
  editar plantillas de SLA y registrar o corregir contratos piden contraseña
  y código con `saveSlaTemplateWithConfirmation` y
  `saveSupportContractWithConfirmation`). La barra lateral agrega «SLA» con
  `console.sla.read` y la ficha de la empresa, la pestaña «Soporte».
- **Sin comentarios en el código** (fundador, 2026-12-01): el código de la
  consola no lleva comentarios; las razones viven en este ADR.
