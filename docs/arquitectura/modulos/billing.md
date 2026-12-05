# Plataforma: plan, módulos y pagos (`platform/billing`)

## Responsabilidad

Qué módulos existen y cuáles tiene cada empresa: el contrato de módulo
(`defineModule`), el registro que valida el conjunto, el guard de servidor
(rol + módulo + solo lectura + límite), activar y quitar módulos, el plan de
una empresa (lo asigna el personal de plataforma), los pagos manuales por
transferencia y la lista de precios de referencia del sitio. No hay cobro en
línea (ADR 0037).

## Servicios públicos (`index.ts`)

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Contrato | `contract.ts` | `defineModule`, `validateModuleContract`, `PLATFORM_FEATURES` (`catalog`, `contacts`) |
| Registro | `registry.ts` | `createModuleRegistry`: ids únicos, una sola base, dependencias registradas y sin ciclos, cada permiso con un dueño; si falla, la aplicación no arranca. Desde MOD-B valida `integratesWith` y `conflictsWith` y ofrece `integrationsOf` y `conflictsOf` |
| Guard | `guard.ts` | `getModuleAccess()` (pantallas: `can`, `hasModule`, `moduleState`), `assertModulePermission` (servicios), `requireModulePermission`, `assertWithinLimit`, `isReadOrExport` |
| Activar módulos | `modules.ts` | `activateModule`, `deactivateModule` (bloquean la empresa y respetan dependencias); desde MOD-B rechazan también módulos incompatibles (`conflictsWith`), igual que `provisionCompany` |
| Plan de una empresa | `provisioning.ts` | `provisionCompany` (exige `console.plan.manage`; límites, módulos, vigencia; avisa el trabajo a medias de lo que se quita), `provisionCompanyWithConfirmation` (lo que usan las pantallas: contraseña y código, ADR 0096), `isPlatformStaff`, `requirePlatformStaff(permiso)` |
| Empresas en la consola | `companies.ts` | `listCompaniesForStaff` (paginada, búsqueda palabra por palabra desde WMS-111, filtro por estado comercial, contacto del titular solo con `console.company.contact.read`), `getCompanyPlan` (registra la consulta en la bitácora de plataforma), `getConsoleOverview`, `companyStateWhere` (la misma condición para Inicio y la lista; WMS-105) |
| Vista del plan | `overview.ts`, `validity.ts` | `getPlanOverview`, aviso de vencimiento (`renewalDaysLeft`, `renewalText`) |
| Ficha de la empresa | `company-insights.ts` | `getCompanySummaryExtras`, `getCompanyConfiguration` (solo conteos y ajustes, nunca secretos), `getCompanyUsage` (sin inventar llamadas a la API), `getCompanyHistory` (las dos bitácoras, sin nombres de personas de la empresa; pagos solo con `console.payment.read`); `exportCompaniesForStaff` en `companies.ts` (WMS-106, ADR 0097) |
| Pagos | `payments.ts` | `recordManualPayment` (rechaza una empresa de demostración), `reverseManualPayment`, `listManualPayments(quienConsulta, empresa)`; cada una exige su permiso `console.payment.*` y las pantallas usan los envoltorios `…WithConfirmation` (ADR 0096) |
| Búsqueda de la consola | `console-search.ts` | `searchCompaniesForStaff` (nombre, identificador y, con `console.company.contact.read`, correo del titular) y `searchDemosForStaff`; cada una vuelve a comprobar su permiso (WMS-111, ADR 0102) |
| Demostraciones | `demo.ts` | `createDemoCompany` (personal de plataforma: empresa marcada `isDemo` para una cuenta existente sin empresa, con plan fijo `DEMO_PLAN` y el trabajo `platform.demo_prepare` en la misma transacción), `previewDemoAccount` (muestra a quién irá antes de crear; nunca a personal de plataforma), `claimDemoPreparation`/`finishDemoPreparation` (el worker), `listDemoCompanies`, `getDemoCompany` (WMS-44) |
| Prueba de carga | `load-test.ts` | `createLoadTestCompany`, `disableLoadTestCompany` (solo personal ADMIN; los usa el comando `npm run stress:company`, no la app ni `index.ts`): empresa de demostración «Prueba de carga AAAA-MM-DD» con N cuentas `carga.<n>.<marca>@carga.invalid` y su cupo de usuarios ampliado con `provisionCompany`; desactivar usa `disableMember` (ADR 0103) |
| Sitio | `prices.ts`, `contact.ts` | `PLAN_TIERS` (referencia, nada se cobra desde aquí), `CONTACT_EMAIL` |

## Permisos

`platform.module.read|activate|deactivate`, `platform.plan.read|change`,
`platform.capacity.read`, `platform.subscription.create|cancel`,
`platform.billing.read|manage`; `platform.provisioning.manage` no lo concede
ningún rol de empresa (solo personal de plataforma). Los de contratar,
cancelar y cambiar plan son solo del titular (`OWNER_ONLY_PERMISSIONS`).

## Tablas

`plan_version`, `plan_offer`, `plan_module_price` (precios versionados, no se
modifican), `subscription`, `subscription_item`, `manual_payment`
(inmutable), `platform_staff`. Historial que nada escribe: `checkout_order`,
`promo_code`, `payment_event`. `demo_company`: cómo se preparó cada empresa
de demostración (estado `PREPARING`/`READY`/`FAILED`, juego de datos, quién la
pidió; solo cambia su estado, no se borra). La marca es `organization.isDemo`
(no cambia, disparador). Lo que una empresa puede usar hoy está en
`entitlement` ([entitlements](entitlements.md)).

## Ajustes y trabajos

Recibe del registro de módulos `moduleOpenWork` para avisar al quitar un
módulo. Trabajo `platform.demo_prepare` (un solo intento): su manejador vive
en el registro de módulos (`src/modules/registry/demo.ts`), que carga el juego
de datos por los servicios reales.

## ADR

0007 (contrato y registro), 0008 (modelo comercial), 0009 (consola interna),
0027 (pagos manuales), 0028 (compra en línea, historial), 0037 (sin cobro en
línea), 0089 (empresa de demostración).
