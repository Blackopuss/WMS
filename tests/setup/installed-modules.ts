import { inventoryModule } from "@/modules/inventory/contract";
import { productionModule } from "@/modules/production/contract";
import { purchasingModule } from "@/modules/purchasing/contract";
import { qualityModule } from "@/modules/quality/contract";
import { createModuleRegistry } from "@/platform/billing";
import { declareModuleDependencies } from "@/platform/entitlements";

export const installedContracts = [
  inventoryModule,
  purchasingModule,
  productionModule,
  qualityModule,
] as const;

export function declareInstalledModules(): void {
  declareModuleDependencies(createModuleRegistry(installedContracts));
}
