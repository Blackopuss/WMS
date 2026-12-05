# Plataforma: derechos y cupos (`platform/entitlements`)

## Responsabilidad

Qué puede usar una empresa ahora (módulos y límites, con su vigencia) y
cuánto de cada límite está usando. Solo depende de la base, así que cualquier
área puede preguntar.

## Servicios públicos (`index.ts`)

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Derechos | `entitlements.ts` | `getEntitlements` (con caché corta), `getFreshEntitlements` (para decidir), `invalidateEntitlements` (llamarla tras escribir `entitlement`), `readLimit(tx, …)` dentro de una transacción; `readModuleStates(cliente, empresa)`: módulos activos y en solo lectura con el cliente del llamador (WMS-59, para los roles ligados a un módulo) |
| Cupos | `quota.ts` | `consumeQuota`, `releaseQuota` (altas y archivos), `reserveQuota` → `confirmReservation` / `releaseReservation` (importaciones), `ensureQuotaRows` (al dar de alta el plan), `getQuotaUsage` |

**Estado efectivo (MOD-B, ADR 0109):** un módulo está «activo» solo si su
derecho está vigente y también lo están todos los módulos de los que
depende, directos o no; si falta alguno queda en «solo lectura» y
`waitingFor(módulo)` dice cuáles. El cálculo es `effectiveModuleStates`
(`module-relations.ts`, puro) y lo aplican `getEntitlements`,
`getFreshEntitlements` y `readModuleStates`. Las dependencias las declara
el registro de módulos con `declareModuleDependencies` al cargarse; un
proceso que evalúa derechos sin haberlas declarado falla con
`ModuleDependenciesNotDeclaredError`. Un proceso nuevo (script, tarea)
que use servicios de módulos importa `@/modules/registry` al arrancar.

Nunca se cuentan filas para decidir si algo cabe: decide el contador, dentro
de la transacción del alta.

## Permisos

Ninguno propio; lo consultan el guard de [billing](billing.md) y los servicios
que dan de alta.

## Tablas

`entitlement` (un módulo o un límite por fila, con vigencia), `quota_usage`
(contador por empresa y clave).

## Ajustes y trabajos

Ninguno.

## ADR

0008 (modelo comercial). Pasos MOD-04 (derechos), MOD-07 y MOD-08 (cupos y
transacciones).
