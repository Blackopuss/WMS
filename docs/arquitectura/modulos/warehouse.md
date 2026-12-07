# Módulo Almacén avanzado (`warehouse`)

Carpeta `src/modules/warehouse` (solo el contrato, `contract.ts`). MOD-C1,
ADR 0110. Opcional, depende de `inventory` e integra con `purchasing`,
`production` y `quality`. Dueño de los permisos `warehouse.*`: varios
almacenes, niveles, capacidad y restricciones de ubicación, tarimas,
empaque, olas, reposición, traslados entre almacenes, programas de conteo,
sugerencias de reubicación y clasificación ABC.

El código de esas funciones sigue en `src/modules/inventory` y
`src/platform/locations` (moverlo es de MOD-C2). Lo que el módulo cambia
es quién puede **crear** ese trabajo:

- **Segunda llave:** cada punto de creación llama `assertModuleInUse` al
  principio y `assertModuleInUseWithin(tx, organizationId, "warehouse")`
  dentro de su transacción, después de su último candado y antes de
  escribir (lista en la sección 3.6 del ADR 0110; prueba por punto en
  `tests/modularity/warehouse-key.int.test.ts`). La plataforma nombra el id
  `"warehouse"` en sus puntos de creación hasta MOD-B2.
- **Congelar:** terminar lo empezado (recibir un traslado en camino,
  terminar un empaque, entregar un acomodo, aplicar un conteo generado,
  cancelar un borrador de traslado con `inventory.facility_transfer.resolve`)
  no pide el módulo.
- **Ajuste efectivo:** los 14 ajustes declarados con `module: "warehouse"`
  se leen con su valor por omisión mientras el módulo no esté en uso.
- Rondas `inventory.replenishment` e `inventory.cycle_counts` y avisos de
  traslados declaran `module: "warehouse"`.
- Trabajo abierto al quitarlo: `warehouseOpenWork`
  (`src/modules/inventory/warehouse-open-work.ts`).
