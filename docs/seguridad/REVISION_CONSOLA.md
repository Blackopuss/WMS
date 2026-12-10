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

## Base de conocimiento (WMS-110, ADR 0100)

| Amenaza | Control |
| --- | --- |
| Una empresa lee artículos internos o las ligas de sus tickets | Ninguna pantalla, Server Action ni ruta de la empresa o de la API lee `kb_article`, `kb_article_version` ni `support_ticket_article`; `getCompanyTicket` no las incluye (prueba). La sesión de soporte dentro de una empresa no da acceso a la consola. |
| Cobranza o Consulta cambian artículos | `console.kb.manage` solo para ADMIN y SUPPORT; cada servicio vuelve a llamar `assertStaffPermission`, que deja `DENIED`. |
| Quien solo lee ve borradores con información a medio revisar | Sin `console.kb.manage`, un borrador o un archivado «no existe» (lista, ficha, búsqueda). |
| Inyección de HTML o scripts en el cuerpo de un artículo | El cuerpo es texto; `parseArticleBody` lo convierte en bloques que React pinta como texto; nada de `dangerouslySetInnerHTML` (una prueba revisa los archivos de la pantalla). |
| Enlaces de un artículo que llevan fuera (phishing) o con `javascript:` | Solo `[texto](/ruta)` con `isInternalHref`; al guardar se rechaza cualquier otro y, si llegara a la base, se pinta como texto. |
| Comodines en la búsqueda (`%`, `_`, `\`) recorren toda la tabla o encuentran de más | Se escapan antes de `contains`; hasta 6 palabras y 100 caracteres; tope de 20 resultados en `searchArticles`. |
| Se pierde o se reescribe lo que decía un artículo | Las versiones son inmutables y el artículo no se borra (disparadores); la clave, el autor y la fecha de creación no cambian; editar un publicado crea versión nueva con motivo. |
| Dos personas editan a la vez y una pisa a la otra | Candado de la fila del artículo y `revision` esperada en borradores, publicación y versiones nuevas: la segunda recibe «Alguien cambió este artículo mientras lo editabas»; publicar algo ya publicado con otro texto responde lo mismo en vez de descartarlo. |
| Un enlace interno que el navegador convierte en otro host (`/.//evil`, `/%2F%2Fevil`) | `isInternalHref` rechaza segmentos `.` y `..` y `%2F`/`%5C` codificados (vale también para avisos y búsqueda); los enlaces de un artículo no se precargan. |
| Se cambian las ligas de un ticket ya cerrado | Ligar y desligar se rechazan con el ticket cerrado, leído bajo su candado. |
| El personal liga artículos a tickets de otra empresa cambiando el formulario | La empresa sale de la fila del ticket; la liga se escribe con `forOrganization(ticket.organizationId)`, el evento con `platformAuditWriterOf` y desligar busca la liga solo dentro de ese ticket. |
| Secretos o datos personales de clientes en un artículo | Lo dice la pantalla de edición y el ADR; no hay detección automática. La bitácora nunca guarda el cuerpo. |

Riesgos que quedan:

- Lo que alguien escriba por error (un secreto, un dato de cliente) queda
  en el historial inmutable aunque se corrija con una versión nueva;
  quitarlo exige una decisión del fundador y un paso propio.
- Que el artículo siga publicado se revisa justo antes de ligarlo: si se
  archiva en ese instante, queda ligado un artículo archivado (se ve
  marcado y se puede desligar).
- No se revisó en navegador ni con axe (`verify:ui`, `verify:a11y`).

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

## Búsqueda de la consola (WMS-111, ADR 0102)

Amenazas y cómo quedan:

1. **Ver por la búsqueda lo que la pantalla no muestra.** Cada fuente corre
   solo si el rol tiene el permiso de la pantalla que abre (empresas,
   tickets, demostraciones); un grupo sin permiso no corre, no se cuenta y
   no aparece en la ayuda. El correo del titular no se busca ni se muestra
   sin `console.company.contact.read` (Soporte y Consulta no lo tienen),
   así que no se puede deducir con búsquedas por partes. Cada ficha vuelve a
   comprobar su permiso al abrirse. Los servicios de cada área
   (`searchCompaniesForStaff`, `searchDemosForStaff`,
   `searchTicketsForStaff`) son públicos y comprueban el permiso por su
   cuenta: llamados por un rol sin permiso, no devuelven nada.
2. **Directorio de usuarios para Soporte (WMS-105.1).** No hay fuente de
   personas de una empresa: solo empresas, tickets y demostraciones.
3. **Quien no es personal.** `runConsoleSearch` comprueba al personal con
   `assertStaffPermission` antes de leer nada (deja `DENIED` sin el texto);
   la pantalla responde 404 con `requireStaff`. Una fila dada de baja no
   busca.
4. **Comodines y patrones.** `%`, `_` y `\` se escapan en cada `contains`;
   los números de ticket se leen con `documentNumberQuery` (sin expresiones
   que dependan de lo escrito más allá del prefijo fijo).
5. **Datos personales en la bitácora.** Buscar no deja rastro y el texto no
   se escribe en la bitácora ni en el registro del servidor (puede traer
   correos o nombres). Riesgo aceptado: no queda constancia de qué buscó el
   personal; sí de qué fichas abrió y de cada rechazo.
6. **Costo.** Una consulta para el personal y, por fuente, una para volver a
   comprobar el permiso y una o dos para leer, con su tope; 11 sentencias
   para un texto y 13 para un número de ticket (prueba de
   costo). «TK» sin dígitos lee el índice `support_ticket(createdAt, id)`
   y se detiene en el tope. El asunto solo se busca con 3 caracteres o más.
   El nombre de una empresa y el asunto de un ticket se buscan con
   `contains` (pueden recorrer su tabla), como las listas de la consola.
7. **Redirección.** Solo a rutas propias (`isInternalHref`); los
   identificadores pasan por `searchIdPath`.
## SLA y contratos de soporte (WMS-108, ADR 0099)

| Amenaza | Control |
| --- | --- |
| Alguien sin permiso cambia los tiempos comprometidos o el contrato de una empresa | `console.sla.manage` solo ADMIN y BILLING, crítico: contraseña y código en el mismo envío (`confirmStaffAction`, código de un solo uso); el servicio vuelve a llamar `assertStaffPermission`, que deja `DENIED`. |
| Se gasta un código de dos pasos en un envío que se iba a rechazar | Los envoltorios `…WithConfirmation` validan forma, fechas, plantilla, que el contrato sea de esa empresa y que no se encime antes de pedir el código; el núcleo vuelve a validar bajo candado. |
| El personal corrige el contrato de otra empresa cambiando el formulario | El contrato se busca entre los de la empresa de la página, bajo el candado de esa empresa; uno ajeno «no existe» (prueba «a company never edits the contract of another one»). |
| Dos contratos se enciman y un ticket queda medido con dos plantillas | Registro y corrección bloquean la fila de la empresa y comprueban el encime bajo el candado (prueba de carrera con `Promise.all`); un `CHECK` impide terminar antes de empezar. |
| Quedan dos plantillas por omisión | `defaultKey` único (solo `1` o vacío) y toda escritura de plantillas bloquea antes todas las plantillas (prueba de carrera). |
| Alguien reescribe el historial de estados para esconder un SLA vencido | `support_ticket_status_change` lo escriben solo disparadores de `support_ticket`; otros disparadores rechazan `UPDATE` y `DELETE`. |
| Cobranza o Consulta ven tickets por la puerta del SLA | El estado del SLA solo se calcula dentro de las pantallas de tickets (que piden `console.ticket.read`) y además pide `console.sla.read`; la pestaña «Soporte» de la empresa muestra a BILLING solo el total de horas del mes, nunca tickets, personas ni textos. |
| La empresa ve compromisos que no son contractuales | La empresa no ve el SLA en esta entrega; la plantilla sembrada se marca «Provisional, no contractual» en cada pantalla de la consola. |
| Un cálculo de tiempo hábil se queda en un ciclo o tumba la consola | El calendario exige al menos un día hábil y apertura antes del cierre (servicio y `CHECK`); sumar tiempo hábil se detiene a los 3,700 días; al guardar se rechazan las metas que el horario no alcanza en ese rango (`guaranteedBusinessMinutes`); si aun así un ticket no se puede medir, muestra «No se puede calcular» y la pantalla sigue; el filtro «Vencidos» y los conteos de Inicio revisan como mucho 2,000 tickets sin cerrar y lo dicen si hay más. |
| Se gasta o se salta la confirmación por un cambio entre la revisión previa y la escritura | Si la revisión previa ve un rechazo, el envoltorio devuelve ese error sin llamar al núcleo; el núcleo solo corre después de confirmar y vuelve a validar bajo candado. |

Riesgos que quedan:

- Cambiar una plantilla recalcula el SLA de los tickets anteriores que mide
  (no hay copia por ticket): la bitácora de plataforma registra quién y
  cuándo, no los valores anteriores.
- Los tickets abiertos antes de la migración tienen un historial
  aproximado (su creación y, si cambiaron, su última actualización).
- La hora del historial la pone el reloj de la base (`UTC_TIMESTAMP(3)`) y
  la de creación la del ticket; en la misma máquina la diferencia es de
  milisegundos.
## Avisos de la mesa de ayuda al personal (WMS-112, ADR 0108)

| Amenaza | Control |
| --- | --- |
| Cobranza o Consulta se enteran de tickets por un aviso | El contador, la lista «Por atender» y la preferencia piden `console.ticket.read` (pantalla con `requireStaff`, servicio con `assertStaffPermission`, que deja `DENIED`); la ronda solo cuenta roles con ese permiso, aunque tengan una preferencia vieja encendida, y vuelve a revisarlo antes de cada envío. |
| Un correo saca datos de la empresa o del ticket | El correo solo lleva número, prioridad, el hecho y el enlace a la consola: nunca asunto, mensajes, nombre de la empresa ni de quien reporta (prueba que busca el asunto, el cuerpo y el nombre de la empresa en el texto). |
| Una cuenta que dejó de ser personal sigue recibiendo avisos | Justo antes de mandar se revisa que la fila de `platform_staff` siga activa, el rol vigente (y `console.sla.read` para los de SLA), la preferencia encendida, el correo confirmado y los dos pasos activos; si no, queda `SKIPPED` con su motivo. |
| Un aviso viejo o falso («SLA vencido» de un ticket contestado tarde, un ticket nuevo ya contestado) | Solo cuentan relojes de SLA que siguen corriendo, en la lista y en el correo; antes de mandar se vuelve a comprobar que el hecho siga vigente. |
| Alguien enciende o apaga los avisos de otra persona | La Server Action toma a la persona de `requireStaff`; el servicio solo escribe la fila de quien llama. El cambio queda en la bitácora de plataforma. |
| Una ola de correos repetidos (o dos workers a la vez) | La llave única por ticket y hecho impide crear el mismo aviso dos veces, también entre procesos (prueba con `Promise.all`); cada correo se reclama con una actualización condicionada; topes de 100 avisos y 50 correos por vuelta; solo hechos de las últimas 24 horas. |
| Un ticket asignado avisa a quien no lo atiende | Asignado avisa solo a su responsable, revisado otra vez al enviar. |

Riesgos que quedan:

- La lista y el contador de la consola se calculan al cargar la página; no
  hay aviso en tiempo real.
- Un aviso no se repite aunque el reloj del SLA vuelva a quedar por vencer
  después de una pausa.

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

## Identidad en la línea de comandos (MOD-C1, 2026-12-10, ADR 0110 punto 19)

| Amenaza | Defensa | Prueba |
| --- | --- | --- |
| Atribuir la migración de derechos a alguien con solo escribir su correo | `--personal` exige contraseña y código de dos pasos con el inicio de sesión de Better Auth; sin los dos no hay confirmación | `entitlement-migration-identity.int.test.ts` |
| Adivinar la contraseña desde el servidor | `reserveAttempt` sobre `stepUp` antes de verificar; 5 fallos bloquean 15 minutos, también la confirmación de la consola | «five failures lock the account» |
| Repetir un código visto | Candado `totpUsed`, el mismo de Ingresar | «an app code works once» |
| Reusar una confirmación vieja o de otra operación | Sesión de 5 minutos consumida (borrada) dentro de la transacción que escribe; se vuelve a leer el rol `ADMIN` | «a confirmation works once», «an expired confirmation…» |
| Secretos en la pantalla, argumentos, registros o bitácora | Se piden sin eco o por la entrada estándar; nunca en argumentos ni entorno; el token no sale de la memoria del proceso; los eventos guardan el campo que falló, no su valor | pruebas de mensajes y bitácora, pseudoterminal a mano |

Límite aceptado: quien ya tiene la cuenta del sistema del servidor puede leer
`.env.local` y escribir en la base sin el comando. `--personal` atribuye la
ejecución normal; no sustituye el control de acceso al servidor.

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
