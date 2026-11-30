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

## Riesgos que quedan

- **La bitácora se protege de la aplicación, no de quien administra
  MySQL:** con acceso directo a la base se pueden quitar los disparadores.
  Mitigación propuesta: copia diaria inmutable fuera de la base (S3 Object
  Lock) o cadena de huellas, a evaluar con costos en WMS-109.
- **Correlación:** dentro de una Server Action, los eventos de una misma
  petición pueden llevar identificadores distintos (el de la página sí es
  uno). Se correlacionan hoy por persona y hora.
- **Soporte dentro de una empresa:** con la ventana del titular abierta,
  quien tiene `console.support.enter` lee la empresa como Consulta, lo que
  incluye la lista de su equipo con correos (ADR 0029, ya existía). Si el
  fundador quiere que soporte nunca vea datos personales, es un paso propio.
- Las pantallas nuevas no se revisaron en navegador (`verify:ui`,
  `verify:a11y`).

## Respuesta a incidentes (personal)

- **Cuenta del personal comprometida:** `almacen staff remove <correo>`
  corta la consola y el acceso de soporte en la siguiente petición (el rol se
  lee en cada una); después revisar `/interno/bitacora` filtrando por
  resultado y la bitácora de las empresas que tocó.
- **Muchos intentos de confirmación fallidos:** llega un correo a
  `ALERT_EMAIL` con la cuenta; la bitácora muestra `console.step_up_failed`
  con el campo que falló.
