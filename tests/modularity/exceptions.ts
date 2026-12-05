import type { AccessKind } from "./source-scan";

export type TableException = {
  id: string;
  file: string;
  model: string;
  kind: AccessKind;
};

const tables = (
  id: string,
  file: string,
  kind: AccessKind,
  models: readonly string[],
): TableException[] => models.map((model) => ({ id, file, model, kind }));

export const TABLE_EXCEPTIONS: readonly TableException[] = [
  ...tables("E-01", "src/platform/locations/facilities.ts", "read", [
    "container",
    "equipment",
    "facilityTransfer",
    "incident",
    "outboundOrder",
    "pickWave",
    "productionOrder",
    "productionRequest",
    "purchaseOrder",
    "purchaseRequest",
    "qualityInspection",
    "shipment",
    "stockBalance",
    "stockCount",
    "stockReservation",
    "warehouseTask",
  ]),
  ...tables("E-02", "src/platform/locations/hierarchy.ts", "read", [
    "container",
    "productionOrder",
    "stockBalance",
    "stockCount",
  ]),
  ...tables("E-03", "src/platform/catalog/products.ts", "read", [
    "exitImportRow",
    "purchaseOrderLine",
    "purchaseReceiptLine",
    "stockBalance",
    "stockCountLine",
    "stockMovementLine",
    "stockReservation",
    "warehouseTask",
  ]),
  ...tables("E-04", "src/platform/billing/company-insights.ts", "read", [
    "outboundOrder",
    "productionOrder",
    "purchaseOrder",
    "stockMovement",
  ]),
  ...tables("E-06", "src/modules/registry/demo.ts", "read", ["warehouseTask"]),
  ...tables("E-30", "src/modules/production/orders.ts", "write", [
    "stockReservation",
    "warehouseTask",
  ]),
  ...tables("E-30", "src/modules/production/orders.ts", "lock", [
    "warehouseTask",
  ]),
  ...tables("E-31", "src/modules/inventory/outbound-waits.ts", "write", [
    "productionRequest",
  ]),
  ...tables("E-32", "src/modules/inventory/issue.ts", "lock", [
    "productionOrder",
  ]),
  ...tables("E-32", "src/modules/inventory/tasks.ts", "lock", [
    "productionOrder",
  ]),
  ...tables("E-33", "src/modules/quality/inspections.ts", "lock", [
    "customerReturn",
  ]),
  ...tables("E-34", "src/modules/production/close.ts", "lock", [
    "warehouseTask",
  ]),
  ...tables("E-40", "src/modules/inventory/issue.ts", "read", [
    "productionOrderLine",
  ]),
  ...tables("E-40", "src/modules/inventory/outbound-waits.ts", "read", [
    "productionRequest",
  ]),
  ...tables("E-40", "src/modules/inventory/production-batch.ts", "read", [
    "productionReportLine",
  ]),
  ...tables("E-41", "src/modules/inventory/labels.ts", "read", [
    "purchaseReceipt",
  ]),
  ...tables("E-41", "src/modules/inventory/traceability.ts", "read", [
    "purchaseOrder",
    "purchaseReceipt",
  ]),
  ...tables("E-42", "src/modules/inventory/customer-returns.ts", "read", [
    "qualityInspection",
  ]),
  ...tables("E-42", "src/modules/inventory/production-batch.ts", "read", [
    "qualityInspection",
  ]),
  ...tables("E-43", "src/modules/production/close.ts", "read", [
    "qualityInspection",
  ]),
  ...tables("E-43", "src/modules/production/recipes.ts", "read", [
    "qualityInspection",
  ]),
  ...tables("E-43", "src/modules/production/reports.ts", "read", [
    "qualityInspectionResult",
  ]),
  ...tables("E-45", "src/modules/quality/inspections.ts", "read", [
    "purchaseReceiptLine",
  ]),
];

export const CORE_CYCLE_E23 = [
  "platform/auth",
  "platform/authorization",
  "platform/billing",
  "platform/custom-fields",
  "platform/locations",
  "platform/notifications",
  "platform/settings",
  "platform/staff",
  "platform/tenancy",
  "platform/terminals",
] as const;

export const CORE_MUTUAL_PAIRS: Readonly<Record<string, string>> = {
  "platform/auth <-> platform/notifications": "E-21",
  "platform/auth <-> platform/terminals": "E-22",
  "platform/authorization <-> platform/notifications": "E-21",
  "platform/billing <-> platform/locations": "E-20",
  "platform/billing <-> platform/settings": "E-20",
};

export const FILES_NAMING_MODULE_PERMISSIONS: Readonly<Record<string, string>> =
  {
    "src/components/app-shell/nav.ts": "E-18",
    "src/platform/api/capabilities.ts": "E-13",
    "src/platform/api/http.ts": "E-13",
    "src/platform/authorization/catalog.ts": "E-10",
    "src/platform/authorization/policy.ts": "E-11",
    "src/platform/catalog/conversion-service.ts": "E-15",
    "src/platform/catalog/presentations.ts": "E-15",
    "src/platform/catalog/products.ts": "E-15",
    "src/platform/contacts/suppliers.ts": "E-14",
    "src/platform/custom-fields/rules.ts": "E-17",
    "src/platform/files/purposes.ts": "E-12",
    "src/platform/locations/custom-values.ts": "E-16",
    "src/platform/locations/facilities.ts": "E-16",
    "src/platform/locations/hierarchy.ts": "E-16",
    "src/platform/locations/locations.ts": "E-16",
  };

export const CORE_AREAS_WITH_UNSCOPED_DB_E57 = [
  "platform/api",
  "platform/audit",
  "platform/auth",
  "platform/authorization",
  "platform/automations",
  "platform/billing",
  "platform/jobs",
  "platform/knowledge",
  "platform/legal",
  "platform/ops",
  "platform/staff",
  "platform/support",
  "platform/tenancy",
  "platform/terminals",
] as const;

export const LINKS_GATED_BY_THEIR_PAGE: Readonly<Record<string, string>> = {
  "src/app/(app)/inventario/status-stock-list.tsx": "quality",
};

export const COUPLINGS_WITHOUT_DECLARED_RELATION: Readonly<
  Record<string, string>
> = {
  "inventory -> purchasing": "E-41",
  "inventory -> quality": "E-42",
};
