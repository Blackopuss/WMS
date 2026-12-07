import { analyticsModule } from "@/modules/analytics/contract";
import { inventoryModule } from "@/modules/inventory/contract";
import { productionModule } from "@/modules/production/contract";
import { purchasingModule } from "@/modules/purchasing/contract";
import { qualityModule } from "@/modules/quality/contract";
import { warehouseModule } from "@/modules/warehouse/contract";
import { createModuleRegistry } from "@/platform/billing";
import { declareModuleDependencies } from "@/platform/entitlements";

export const installedContracts = [
  inventoryModule,
  warehouseModule,
  analyticsModule,
  purchasingModule,
  productionModule,
  qualityModule,
] as const;

export function declareInstalledModules(): void {
  declareModuleDependencies(createModuleRegistry(installedContracts));
}
