import { afterAll, beforeAll } from "vitest";

import { createModuleRegistry, defineModule } from "@/platform/billing";
import {
  declareModuleDependencies,
  invalidateEntitlements,
} from "@/platform/entitlements";

import { installedContracts } from "./installed-modules";

export const legacyGraph = () =>
  createModuleRegistry(
    installedContracts.map((contract) =>
      contract.id === "quality"
        ? defineModule({
            ...contract,
            dependsOn: ["production"],
            integratesWith: ["purchasing", "warehouse"],
          })
        : contract,
    ),
  );

export function underLegacyGraph(): void {
  let restore: () => void = () => {};
  beforeAll(() => {
    restore = declareModuleDependencies(legacyGraph());
    invalidateEntitlements();
  });
  afterAll(() => {
    restore();
    invalidateEntitlements();
  });
}
