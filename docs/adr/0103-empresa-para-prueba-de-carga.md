# ADR 0103 — Empresa para la prueba de carga en el servidor

Fecha: 2026-12-01 · Estado: aceptada · Paso: prueba de estrés en el servidor
(pedido del fundador) · Usa ADR 0089 (empresa de demostración), ADR 0096
(roles del personal y bitácora de plataforma) y ADR 0059 (sesiones del equipo)

## Contexto

El fundador pidió probar la aplicación ya desplegada con unas 10 personas a la
vez, cada una con su rol, en un entorno real. En producción no hay forma de
crear cuentas sin correo: el registro y las invitaciones mandan un enlace, y
las cuentas de prueba no tienen buzón. Hace falta un camino que el personal de
plataforma corra en el servidor, que use los servicios reales y que no pueda
tocar ninguna otra empresa.

## Decisión

Un comando de consola, `almacen stress:company` (`npm run stress:company`,
`scripts/stress-company.mts`, con el gancho de `server-only` del worker), con
dos órdenes:

- `crear <correo de personal ADMIN> [personas=10]` (de 1 a 30). Exige que el
  correo sea de personal de plataforma activo con el rol **ADMIN**; si no,
  sale sin escribir nada. Crea una cuenta titular verificada con una
  contraseña al azar que nadie conoce, y para ella una **empresa de
  demostración** con `createDemoCompany` (ADR 0089): marcada `isDemo`, datos
  de ejemplo cargados por el worker, sin pagos, sin correos a proveedores, sin
  API ni webhooks, y en solo lectura a los 14 días. Después amplía solo el
  cupo de usuarios a personas + 1 con `provisionCompany`, con los mismos
  módulos, cupos y vigencia que ya tenía (no revive nada). Las cuentas de
  prueba se crean con `prepareInvitedAccount` + `insertInvitedAccount` en una
  transacción que toma `lockOrganization` y llama `assertSeatAvailable` por
  cada persona, con un rol que antes revisa `checkInvitationRoles` como si las
  invitara el titular. Roles en este orden (se repite si hay más de 10):
  supervisor, warehouse, operator (3), forklift (2), buyer, manager, viewer;
  ninguno exige dos pasos. Todas comparten una contraseña de 24 caracteres
  generada con `crypto`, que el comando imprime una sola vez junto con el id
  de la empresa, los correos y el rol de cada una. Bitácora de la empresa
  `team.load_test_member_added` por cuenta y bitácora de plataforma
  `console.load_test_company_created`, con el personal ADMIN como actor.
- `desactivar <id de empresa> <correo de personal ADMIN>`. Solo actúa sobre
  una empresa de demostración cuyo nombre empieza por «Prueba de carga».
  Desactiva con `disableMember` (a nombre del titular) cada cuenta
  `carga.…@carga.invalid` activa, sin borrar nada, y además le pone a cada una
  una contraseña nueva al azar que no se imprime y cierra todas sus sesiones,
  de cualquier empresa: la contraseña impresa al crear, que queda en las
  transcripciones de quien hizo la prueba, deja de servir. Deja
  `console.load_test_company_closed` en la bitácora de plataforma. Repetirlo
  vuelve a cambiar las contraseñas y no desactiva nada más.

**Los correos son `@carga.invalid`, no `@example.test`.** `.invalid` nunca
existe (RFC 2606) y `sendEmail` lo rechaza antes de hablar con el servidor
SMTP. Así, el correo de bienvenida de la demostración y las alertas de acceso
desde un dispositivo nuevo (WMS-68) que provoca la prueba fallan en el
servidor, sin mandar nada a la cuenta de correo real ni provocar rebotes hacia
el remitente.

Las altas de las cuentas se escriben fuera de `withTeamChange`, como lo hace
`join` al aceptar una invitación (`invitation-accept.ts`): en una sola
transacción con el candado de la empresa (`lockOrganization`), la revisión de
asientos (`assertSeatAvailable`) por cada persona y los roles revisados antes
con `checkInvitationRoles` como si los diera el titular. `withTeamChange` es
para cambiar a alguien que ya es miembro; aquí todavía no existe.

La lógica vive en `src/platform/billing/load-test.ts`, fuera de `index.ts`: la
app no la puede llamar; solo el comando y sus pruebas.

Con `.invalid`, `sendEmail` lanza un error común, no `InvalidEmailError`, y
cada alerta de acceso se intenta 5 veces antes de quedar «No se pudo enviar».
Se deja así: las pruebas de órdenes de compra, alertas de acceso y avisos usan
`.invalid` justamente como un servidor que no responde para probar los
reintentos, y cambiarlo las rompería; cada intento falla en el mismo proceso,
sin red, y no cuesta nada medible.

## Consecuencias

- Las cuentas de prueba no aceptaron los términos: cada una los acepta al
  entrar por primera vez (`/acepta-terminos`), como cualquier persona.
- Lo que la prueba hace queda en la empresa de prueba (bitácora, movimientos,
  tareas: solo-agregar). La empresa no se borra; queda marcada como
  demostración y vence sola.
- Si el comando falla a la mitad (por ejemplo, después de crear la cuenta
  titular), lo creado se queda; se corre otra vez y nace otra empresa.
- Riesgo aceptado: quien tenga la contraseña impresa entra a esas cuentas
  mientras dure la prueba; `desactivar` las desactiva y cambia su contraseña, y
  se corre al terminar.
- Riesgo aceptado, propio de un comando de servidor: como `staff add`, el
  comando llama a los servicios sin pedir contraseña ni código de dos pasos.
  Quien tenga una consola como la cuenta `almacen` firma la bitácora a nombre
  del correo de personal ADMIN que escriba; el correo solo debe ser de
  personal ADMIN activo.

Pruebas en `tests/platform/stress-company.int.test.ts`.
