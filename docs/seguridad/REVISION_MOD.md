# Revisión de amenazas — etapa MOD (MOD-01 a MOD-11)

Fecha: 2026-10-04. Complementa `REVISION_PLT.md` y `REVISION_USR.md`. Hecha por la misma IA que implementó la etapa; falta una revisión independiente (Codex) antes del piloto.

## Qué se agregó

- Contrato y registro de módulos (ADR 0007).
- Modelo comercial con precios versionados e inmutables (ADR 0008).
- Derechos efectivos por empresa con caché corta; guard de servidor rol → módulo → límite.
- Activar y desactivar módulos con dependencias; contador de cupo de productos; cupo de usuarios.
- Personal de plataforma y consola interna `/interno` (ADR 0009).
- Pantalla «Mi plan»; estados de suscripción (vencido → solo lectura y exportación).

## Amenazas consideradas y control

| Amenaza | Control | Prueba |
| --- | --- | --- |
| Usar un módulo no contratado llamando la acción directamente | `assertModulePermission` / `requireModulePermission`: rol y después módulo | `module-guard.int.test.ts` |
| Un cliente se concede módulos, cupos o vigencia | No hay acción de cliente que escriba derechos; solo `provisionCompany` (personal) y el sembrado de desarrollo | `provisioning.int.test.ts`, `negative-by-role.int.test.ts` |
| Titular o administrador usa la consola interna | `requirePlatformStaff` (sesión + MFA activa + fila en `platform_staff`) en layout, páginas y acción; el servicio lo comprueba otra vez; 404 para los demás | `provisioning.int.test.ts`, `verify:ui` |
| Alguien se nombra personal de plataforma | No existe pantalla ni acción; solo `npm run staff` con acceso a la base | Revisión de código |
| Rebasar el cupo con solicitudes simultáneas | Un `UPDATE` condicional por lugar (productos); conteo bajo bloqueo de la empresa (usuarios) | `quota.int.test.ts`, `seats.int.test.ts` |
| Dejar un módulo sin su dependencia | Registro valida al arrancar; activar/quitar bajo bloqueo de la empresa | `registry.int.test.ts`, `module-activation.int.test.ts` |
| Operar un módulo cuya dependencia venció o nunca se contrató (MOD-B, D-01) | Estado efectivo: el módulo solo está activo si su derecho y los de todas sus dependencias están vigentes; se calcula en cada lectura, en la función de la que leen el guard, los roles ligados a módulo, la API y las rondas | `tests/modularity/dependencies.int.test.ts`, `lifecycle.int.test.ts`, `processes.int.test.ts`, `module-relations.test.ts` |
| Evaluar derechos en un proceso que no conoce las dependencias (MOD-B) | El grafo lo declara el registro; sin grafo declarado la evaluación falla con error (denegar por omisión). Nada externo puede declararlo: no hay ruta ni acción que lo toque | `processes.int.test.ts`, `architecture.int.test.ts` (scripts y arranque del servidor) |
| Activar o contratar dos módulos incompatibles (MOD-B) | El registro exige la incompatibilidad declarada por los dos lados; activar y asignar plan la rechazan bajo el bloqueo de la empresa | `dependencies.int.test.ts` (también dos activaciones a la vez), `relations.int.test.ts` |
| Dar a una llave de la API capacidades de un módulo no contratado (MOD-B, D-02) | `createApiKey` lo rechaza y la pantalla no lo ofrece; las rutas ya respondían 404 | `tests/modularity/api.int.test.ts`, `tests/platform/api.int.test.ts` |
| Cambiar precios o cupos de quien ya contrató | Versiones de plan inmutables por disparadores | `commercial-schema.int.test.ts` |
| Seguir operando con el plan vencido | La vigencia se evalúa en cada lectura, aun con caché; vencido = solo lectura y exportación | `entitlements.int.test.ts`, `subscription-states.int.test.ts` |
| Perder datos al vencer o bajar de plan | Nada se borra: los derechos se cierran, los cupos solo bloquean altas | `subscription-states.int.test.ts`, `quota.int.test.ts`, `seats.int.test.ts` |
| Ver el plan o los derechos de otra empresa | Tablas de empresa con `forOrganization` y llaves compuestas | `two-companies.int.test.ts`, pruebas de cada servicio |
| Borrar el rastro de un cambio de plan | `plan.provisioned`, `module.activated/deactivated` en la bitácora solo-agregar de la empresa | `provisioning.int.test.ts`, `module-activation.int.test.ts` |

## Hallazgos

| ID | Severidad | Hallazgo | Estado |
| --- | --- | --- | --- |
| MOD-S01 | Media | Leer el límite por otra conexión dentro de una transacción que tiene bloqueada la empresa agotaba las conexiones (seis invitaciones simultáneas se quedaban esperando hasta el tiempo límite). Un atacante autenticado podía provocar lentitud en su propia empresa. | **Corregido en MOD-08:** `readLimit` usa la misma transacción; regla en `AGENTS.md`. |
| MOD-S02 | Media | Una cuenta del personal de plataforma comprometida puede cambiar derechos de cualquier empresa (no leer ni cambiar sus datos de negocio). | Mitigado: MFA obligatoria y activa, alta solo por línea de comandos, bitácora en cada empresa. Pendiente: avisar por correo al titular cuando cambie su plan y registro propio de accesos del personal. |
| MOD-S03 | Baja | La caché de derechos vive en cada proceso: con varios procesos de servidor, un cambio de plan tarda hasta 15 s en verse en los demás. Los vencimientos no se retrasan. | Aceptado. Anotado para el despliegue (BAS-09). |
| MOD-S04 | Baja | El módulo de un permiso se deduce de su prefijo; un permiso mal nombrado quedaría sin módulo. | Mitigado: el contrato rechaza permisos sin el prefijo del módulo y una prueba exige que cada permiso de negocio tenga dueño. |
| MOD-S05 | Baja | El personal ve nombre de la empresa y nombre y correo del titular de todas las empresas. | Aceptado: mínimo necesario para identificar a quién se le asigna el plan. Mencionarlo en el aviso de privacidad (PIL). |
| MOD-S06 | Informativa | Una empresa nueva no tiene módulos ni cupos hasta que el personal le asigna plan. | Decisión del fundador pendiente: prueba automática al registrarse o alta asistida. |
| MOD-S07 | Informativa | En solo lectura siguen disponibles equipo, bitácora y plan; no se pueden sumar personas porque el cupo de usuarios también venció. | Correcto por diseño. |
| MOD-S08 | Baja | MOD-B: con la consola, un módulo que espera a su dependencia sigue contando como contratado (se precarga en el formulario y se avisa de su trabajo abierto). Sin eso, guardar el plan tal cual habría terminado su derecho sin aviso. | Corregido en MOD-B (hallazgo del revisor independiente): la consola y el aviso de trabajo abierto usan los derechos propios vigentes (`grantedModules`), no el estado efectivo. Prueba en `dependencies.int.test.ts`. |
| MOD-S09 | Informativa | MOD-B: la ronda de automatizaciones apaga las reglas de un módulo que no está activo mientras el plan sigue en uso. Con el estado efectivo, un módulo que espera a su dependencia cuenta como no activo. | Sin efecto hoy: todos los disparadores y acciones son de Inventario y Compras, y Compras solo espera cuando Inventario venció, que deja el plan sin módulos en uso. A revisar en MOD-C1, cuando existan dependencias entre módulos opcionales con automatizaciones. |
| MOD-S10 | Informativa | MOD-B: revisión independiente del cambio (2026-12-05), una vuelta: sin hallazgos críticos; dos mayores (tres pruebas existentes cuyo punto de partida era un módulo sin su dependencia o una llave con una capacidad no contratada, y el script de datos de ejemplo que no cargaba el registro) y cuatro menores, todos atendidos. | Cerrado. Detalle en `docs/arquitectura/modularidad/informe-mod-b.md`. |

## Siguiente revisión

Al cerrar la etapa INV (primeras tablas de negocio: productos, existencias y movimientos).
