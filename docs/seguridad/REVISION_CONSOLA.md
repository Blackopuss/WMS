# Revisión de seguridad: roles del personal y bitácora de plataforma (WMS-105)

Fecha: 2026-11-30 · ADR 0096 · Primera entrega del «WMS Operations Center»

## Qué se agregó

- Roles del personal de plataforma (`ADMIN`, `SUPPORT`, `BILLING`,
  `VIEWER`) con una matriz única de permisos `console.*`
  (`src/platform/staff/permissions.ts`), comprobada en cada pantalla
  (`requireStaff`) y otra vez en cada servicio (`assertStaffPermission`).
- Bitácora de plataforma `platform_audit_event`, solo de agregar.
- Contraseña y código de dos pasos en el mismo envío para asignar planes y
  registrar o anular pagos (`confirmStaffAction` sobre `confirmIdentity`).
- Consola con barra lateral, Inicio con estados comerciales y salud reales,
  lista de empresas paginada con filtros, Bitácora y Personal (solo lectura).
- Línea de comandos `npm run staff -- add|role|remove|list` con rol y
  registro en la bitácora de plataforma.

## Amenazas consideradas y control

| Amenaza | Control |
| --- | --- |
| Alguien fuera del personal entra a la consola | 404 en layout, pantallas y acciones (sesión + dos pasos + fila activa); cada servicio vuelve a comprobar el rol. Quien no es personal no deja eventos (no puede inflar la bitácora). |
| Un rol hace lo que la matriz le niega | Permiso revisado en el servicio con el rol leído de la base en cada llamada; deniega por omisión; prueba por rol de cada servicio (`console-staff.int.test.ts`). |
| Elevación de privilegios propia | No hay pantalla ni Server Action que cambie roles; solo la línea de comandos, que requiere acceso a la base. Una fila nueva sin rol es `VIEWER`. |
| Soporte o consulta obtienen datos personales de clientes | El correo y nombre del titular solo con `console.company.contact.read` (ADMIN, BILLING): el servicio devuelve `null` y la búsqueda por correo no se aplica para los demás. Pagos solo con `console.payment.read`. |
| Acción crítica con una sesión robada | Contraseña y código en el mismo envío; límite de intentos apartado antes de verificar; un código de la app sirve una vez; un código de recuperación se gasta. Una prueba impide que `src/app` llame a los servicios núcleo sin el envoltorio. |
| Reutilizar un código | `totpUsed` en `confirmIdentity`: el segundo uso falla (probado con dos pagos con el mismo código). |
| Personal que pierde el rol sigue dentro de una empresa como soporte | `supportWindowFor` exige `console.support.enter` en cada petición. |
| Alterar o borrar la bitácora desde la aplicación | Disparadores `BEFORE UPDATE` y `BEFORE DELETE` para todos los usuarios; probado contra `update`, `delete` y `deleteMany`. |
| Secretos en la bitácora | `sanitizeMetadata` descarta llaves tipo contraseña, código, token o llave; un fallo de confirmación solo guarda el nombre del campo. Probado. |
| Inundar la bitácora o el buzón de operaciones | Un mismo rechazo (persona, tipo, permiso, empresa) se registra una vez cada 10 minutos; el aviso por correo del límite de intentos sale una vez por bloqueo. |
| Fuga entre empresas | Los servicios cambiados solo agregan comprobaciones; las lecturas de una empresa siguen con `forOrganization` o su `organizationId`. |

## Revisión independiente

Una vuelta, veredicto «unir», sin hallazgos críticos ni mayores. Menores y
lo que se hizo:

1. Se gastaba un código si el formulario de pago o el aviso de trabajo a
   medias del plan rechazaban después de confirmar. **Corregido:** se valida
   todo lo que rechaza sin escribir antes de pedir la confirmación
   (`checkProvision`, esquema de pagos, demostración, motivo de anulación).
2. Correos ilimitados a `ALERT_EMAIL` durante un bloqueo. **Corregido:** un
   aviso por bloqueo (evento `console.step_up_locked`).
3. Cambio de personal y su evento en dos escrituras. **Corregido:** misma
   transacción en `scripts/staff.mts`.
4. Bitácora inflable con rechazos repetidos. **Corregido:** un rechazo igual
   cada 10 minutos.
5. Identificador de correlación con `react.cache` posiblemente distinto
   entre eventos de una misma Server Action. **Pendiente** (abajo).
6. Comentario del esquema fuera de lugar. **Corregido.**
7. `volver` a una versión anterior y alta de personal ahí: queda `VIEWER`.
   **Documentado** en `docs/DESPLIEGUE.md`.

## WMS-105.1 a WMS-105.4 (2026-12-01)

- **Directorio de usuarios y soporte (105.1).** Al revisarlo en el código se
  comprobó que la sesión de soporte usa el rol Consulta, que no tiene
  `platform.team.read`, `platform.session.read` ni `platform.audit.read`: el
  directorio con correos **no** era visible por el acceso de soporte. El
  riesgo anotado en la primera versión de este documento (tomado del
  revisor) era incorrecto. Aun así se cerró por diseño: `SUPPORT_NEVER` en
  `policy.ts` quita a una sesión de soporte el equipo, las sesiones, la
  bitácora, las terminales, el cobro y el rendimiento por persona, sin
  importar el rol que lleve, y `listTeamMembers` exige `platform.team.read`
  en el servicio (antes solo la pantalla). Probado con una ventana de
  soporte real, también contra una persona de otra empresa. Los nombres que
  aparecen junto a operaciones (quién registró un movimiento o tiene una
  tarea) siguen visibles para soporte: son parte del rastro de la
  operación, sin correos; si el fundador quiere ocultarlos, es un paso
  propio.
- **Demostraciones con contraseña y código (105.2).** `console.demo.create`
  es crítica; la pantalla usa `createDemoCompanyWithConfirmation`, que antes
  de pedir el código revisa el rol, el formulario, el juego de datos y la
  cuenta. Probado: contraseña y código equivocados, código repetido, rol sin
  permiso, formulario y cuenta inválidos sin gastar el código.
- **Correlación (105.3).** `src/proxy.ts` pone en cada petición la cabecera
  `x-wms-request-id` (siempre la sobrescribe: lo que mande el navegador no
  cuenta) y `requestTrace` la lee; sin ella, cada evento lleva su propio id.
  Así todos los eventos de una página o de una Server Action comparten el
  mismo identificador. Probado (`console-correlation.int.test.ts`).
- **Bitácora (105.4).** Sin cambios en sus protecciones: tabla separada,
  disparadores contra cambio y borrado, sin secretos, rechazos sin duplicar.

## WMS-106 (2026-12-01)

Revisor independiente sobre WMS-105.1 a WMS-106: «unir», sin críticos ni
mayores. Cinco menores, todos corregidos con su prueba:

1. El Resumen mostraba un pago como «última actividad» a Soporte y Consulta:
   ahora la actividad excluye pagos para quien no tiene `console.payment.read`.
2. El Historial mostraba a Soporte el motivo escrito al asignar un plan:
   el motivo de `plan.provisioned`, `plan.changed` y `console.plan_assigned`
   solo se ve con `console.plan.manage` o `console.payment.read`.
3. Defensa en profundidad: `inventory.summary.read` y
   `platform.automation.read` se agregaron a `SUPPORT_NEVER` (una sesión de
   soporte no los lee aunque el rol de la membresía los tuviera).
4. La búsqueda de empresas trataba `%`, `_` y `\` como comodines: ahora
   son texto.
5. La descarga de la lista rechaza con 404 una petición con
   `Sec-Fetch-Site: cross-site` (además de exigir sesión, dos pasos y
   permiso).

## Mesa de ayuda (WMS-107, ADR 0098)

| Amenaza | Control |
| --- | --- |
| Una empresa lee o contesta el ticket de otra adivinando su id | Toda consulta del lado de la empresa va por `forOrganization` con la empresa de la sesión: el ticket ajeno «no existe» (prueba de aislamiento y fila de ejemplo en `two-companies`). |
| Una persona sin permiso del equipo abre o lee tickets | `platform.support_ticket.read`/`.create` solo para titular y Administración, revisados en la pantalla y otra vez en el servicio (`assertAllowed`). |
| El personal dentro de una empresa con la ventana de soporte lee los tickets como si fuera la empresa | `platform.support_ticket.read` está en `SUPPORT_NEVER`; los tickets solo se leen en la consola con `console.ticket.read`, que queda en la bitácora de plataforma al ser rechazado. |
| Una nota interna llega a la empresa | La consulta de la empresa filtra `internal: false` en el servidor, el tipo que recibe la pantalla no tiene ese campo y los adjuntos salen solo de mensajes visibles; un `CHECK` impide que un mensaje de la empresa sea interno. |
| El personal de Cobranza o Consulta atiende tickets | `console.ticket.*` solo para ADMIN y SUPPORT; cada servicio vuelve a llamar `assertStaffPermission`, que deja `DENIED`. |
| El personal escribe en otra empresa cambiando el formulario | La empresa sale de la fila del ticket, nunca del formulario; la transacción es `forOrganization(ticket.organizationId)` y el evento de plataforma se rechaza si no es de esa empresa (`platformAuditWriterOf`). |
| Se asigna un ticket a alguien que no atiende tickets | `assignTicket` exige `console.ticket.manage` a quien lo recibe. |
| Un adjunto con malware llega al personal o a otra persona de la empresa | Solo imágenes revisadas por su contenido y reconstruidas sin metadatos; **sin escáner, ningún adjunto se descarga** (`withheldUntilScanned` en el propósito: `createFileLink` responde «no existe» para todos). |
| Se llena el disco o la base con tickets | 20 tickets sin cerrar por empresa, 200 mensajes por ticket, 3 imágenes por mensaje y 10 MB por envío, y el espacio del plan (`file_storage_kib`). |
| Datos personales o secretos en el texto de un ticket terminan en las bitácoras o en avisos | Bitácoras y avisos llevan solo el número y el asunto; el formulario pide no escribir contraseñas ni códigos. |
| Dos personas cambian el mismo ticket a la vez | Cada cambio bloquea el ticket y vuelve a leer su estado; el disparador repite las transiciones. |

Riesgos que quedan:

- El tope de 20 tickets abiertos se cuenta sin candado de empresa: dos
  envíos simultáneos podrían dejar 21. Es un freno contra el abuso, no una
  regla de negocio.
- El personal ve el nombre de quien reporta (no su correo): es el mínimo
  para atender.
- Los adjuntos quedan guardados sin revisar hasta que exista un escáner;
  ocupan espacio del plan de la empresa.

## WMS-107: revisión independiente (2026-12-01)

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

## Monitoreo con CloudWatch (WMS-109, ADR 0101)

Preparación sin credenciales: `MONITORING_DRIVER=off` por omisión; con eso
no hay ninguna llamada a AWS.

| Amenaza | Control |
| --- | --- |
| Llaves de AWS en el repositorio, el entorno o los registros | No existe ninguna variable para llaves; las credenciales salen solo del rol de la instancia por IMDSv2, viven en memoria del proceso y se descartan 5 minutos antes de vencer o si AWS dice que vencieron. Una prueba comprueba que ni la respuesta ni los registros llevan la llave, el token de sesión ni la firma. |
| Errores que filtran cabeceras o cuerpo | `MonitoringError` lleva solo operación, estado y el código de AWS limpiado a `[A-Za-z0-9.]`; la pantalla muestra un motivo propio y ese código. |
| Desviar las consultas a otro servidor (SSRF) | El extremo de CloudWatch se arma con la región validada (`[a-z]{2}(-[a-z]+)+-[0-9]`) y el de metadatos es fijo; los extremos de prueba solo se aceptan fuera de producción y hacia el loopback. Sin redirecciones, sin proxy del entorno, tiempo y tamaño de respuesta acotados (1 MB; 16 KB en metadatos). |
| Robo de credenciales de la instancia por otro proceso o contenedor | Se pide IMDSv2 obligatorio con límite de saltos 1 (`docs/MONITOREO.md`); la política del rol es solo `cloudwatch:GetMetricData` y `cloudwatch:ListMetrics`: quien las robe solo lee métricas. |
| Lector de XML lento o engañado | Una sola pasada con `indexOf` que arma un árbol, sin expresiones regulares sobre el contenido; topes de 1 MB, 32 niveles y 100,000 elementos, y una entidad se busca solo en los 8 caracteres siguientes: lineal en los bytes. Pruebas con 110,000 niveles anidados, un millón de `&` y una respuesta plana de casi 1 MB, cada una por debajo de un segundo. Lo que no cumple es `MalformedResponse`. |
| Personal sin permiso ve el servidor o gasta llamadas | Pantalla con `requireStaff("console.health.read")` y servicio con `assertStaffPermission` (deja el evento de rechazo); Cobranza y quien no es personal no llegan a llamar a AWS (probado por rol). |
| Recargas que disparan el costo | Caché de un minuto por ventana (15 s tras un error) y una sola consulta en curso para visitas simultáneas (probado con cinco a la vez: una llamada a `GetMetricData`); nada consulta en segundo plano. |

Riesgos que quedan: sin una cuenta real no está probado que CloudWatch
acepte la petición tal cual ni el formato exacto de sus respuestas (se probó
contra un CloudWatch falso que verifica la firma con código propio y un
IMDSv2 falso); la caché es por proceso (con varias instancias de la app,
cada una consulta por su cuenta); ver no deja bitácora.

Revisión independiente (2026-12-01, veredicto «unir», sin críticos ni
mayores): tres menores corregidos. El lector XML era cuadrático con
anidamiento profundo (110,000 niveles tardaban 66 s de CPU síncrona) y
`decodeXmlText` con muchos `&` sin `;` (un millón tardaba 6.2 s); ambos
quedaron lineales. Varias visitas al vencer la caché consultaban cada una a
AWS; ahora comparten la consulta en curso.

## Riesgos que quedan

- **La bitácora se protege de la aplicación, no de quien administra
  MySQL:** con acceso directo a la base se pueden quitar los disparadores y
  reescribir eventos. Solo una copia externa inmutable (por ejemplo S3
  Object Lock) lo cubre; quedó evaluada en `docs/MONITOREO.md` (WMS-109) y
  no se activó.
- Las pantallas de la consola se revisaron en navegador en WMS-105.5 (ver
  el informe de esa entrega); lo que no se pudo revisar queda anotado ahí.

## Respuesta a incidentes (personal)

- **Cuenta del personal comprometida:** `almacen staff remove <correo>`
  corta la consola y el acceso de soporte en la siguiente petición (el rol se
  lee en cada una); después revisar `/interno/bitacora` filtrando por
  resultado y la bitácora de las empresas que tocó.
- **Muchos intentos de confirmación fallidos:** llega un correo a
  `ALERT_EMAIL` con la cuenta; la bitácora muestra `console.step_up_failed`
  con el campo que falló.
