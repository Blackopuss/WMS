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

## Riesgos que quedan

- **La bitácora se protege de la aplicación, no de quien administra
  MySQL:** con acceso directo a la base se pueden quitar los disparadores y
  reescribir eventos. Solo una copia externa inmutable (por ejemplo S3
  Object Lock) lo cubre; se evalúa con costos en WMS-109 y no se activó.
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
