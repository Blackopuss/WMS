// Public API of the module registry (MOD-02): the contracts of every module
// of the product, checked together when the application starts.
import { analyticsModule } from "@/modules/analytics";
import { inventoryModule } from "@/modules/inventory";
import { productionModule } from "@/modules/production";
import { purchasingModule } from "@/modules/purchasing";
import { qualityModule } from "@/modules/quality";
import { warehouseModule } from "@/modules/warehouse";
import { createModuleRegistry } from "@/platform/billing";
import { declareModuleDependencies } from "@/platform/entitlements";

export { approvalTypes } from "./approvals";
export { automationCatalog } from "./automations";
export { customFieldReservedLabels } from "./custom-fields";
export { DEMO_DATASET_KEYS } from "./demo";
export { evidenceOwners } from "./evidence";
export { makeToOrder } from "./make-to-order";
export { moduleOpenWork } from "./open-work";
export { notificationTypes } from "./notifications";
export { producedOrigin } from "./produced-origin";
export { operationSettings } from "./settings";
export { processDocuments } from "./processes";
export { searchSources } from "./search";
export { webhookEventTypes } from "./webhooks";

/**
 * Installed modules. Inventario, Almacén avanzado, Analítica, Compras,
 * Producción and Calidad
 * can be contracted.
 * A module added here with an unknown or circular dependency stops the
 * application from starting.
 */
export const moduleRegistry = createModuleRegistry([
  inventoryModule,
  warehouseModule,
  analyticsModule,
  purchasingModule,
  productionModule,
  qualityModule,
]);

declareModuleDependencies(moduleRegistry);

export type ModuleId =
  | "inventory"
  | "warehouse"
  | "analytics"
  | "purchasing"
  | "production"
  | "quality";
