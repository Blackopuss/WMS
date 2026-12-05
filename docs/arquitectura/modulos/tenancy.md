# Plataforma: empresas (`platform/tenancy`)

## Responsabilidad

La empresa y la empresa activa de cada sesión. Crea una empresa con su
titular, su almacén principal y su ubicación «General» en una transacción, y
resuelve en cada petición con qué empresa trabaja la persona.

## Servicios públicos (`index.ts`)

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Alta | `organizations.ts` | `createOrganization` (empresa + membresía titular; una empresa por cuenta; su transacción se abre con `LOCKING_TRANSACTION`, D-03), `hasOrganization`, `MEXICO_TIME_ZONES` |
| Contexto | `context.ts` | `requireOrganizationContext()` (sesión + empresa activa revalidada; sin empresa manda a `/crear-empresa`), `resolveActiveOrganization`, `switchOrganization`, `listMyOrganizations` |
| Demostración | `demo.ts` | `isDemoCompany(organizationId)` (lee `organization.isDemo`) y `DEMO_REFUSED_MESSAGE`: lo consultan pagos, envío de órdenes por correo, llaves de la API y webhooks, que se rechazan en una demostración (WMS-44) |
| Soporte | `support.ts` | `openSupportAccess`, `supportWindowFor`: personal de plataforma dentro de una empresa con ventana abierta por el titular |

Toda pantalla y acción de negocio toma `organization.id` y `user.id` de
`requireOrganizationContext()`, nunca del formulario.

`ActiveOrganization.isDemo` (WMS-44) viaja en la misma consulta que ya lee la
empresa; el layout pinta con él el aviso «Empresa de demostración». No abre
ningún atajo de permisos.

Una sesión creada antes del corte de su membresía (`sessionsRevokedAt`,
«Cerrar todas sus sesiones» o desactivar, WMS-40) no entra a esa empresa:
ni como empresa activa, ni por el respaldo, ni con `switchOrganization`
(`SIGN_IN_AGAIN_MESSAGE`). Si no le queda otra empresa,
`requireOrganizationContext()` la borra y manda a «Ingresar». También
anota la última actividad de la sesión (`noteSessionActivity`).

Sesión de terminal (WMS-38): `requireOrganizationContext` devuelve
`terminal`, solo acepta la empresa de la terminal (sin respaldo a otra ni
ventana de soporte; si deja de servir, borra la sesión y manda a
`/terminal`) y anota la actividad cada 30 segundos.
`switchOrganization` responde `TERMINAL_SWITCH_MESSAGE`.

## Permisos

`platform.organization.read|update` (los comprueban las pantallas de
Configuración y [settings](settings.md)).

## Tablas

`organization` (con `isDemo`, que no cambia: disparador
`organization_demo_keep`). La empresa activa de una sesión está en
`session.activeOrganizationId` ([auth](auth.md)).

## Ajustes y trabajos

Ninguno.

## ADR

0005 (empresas), 0029 (acceso de soporte), 0010 (ubicación inicial), 0089
(empresa de demostración).
