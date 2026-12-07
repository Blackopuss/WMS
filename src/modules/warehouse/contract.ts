import { PERMISSIONS } from "@/platform/authorization";
import { defineModule } from "@/platform/billing";

export const warehouseModule = defineModule({
  id: "warehouse",
  name: "Almacén avanzado",
  version: "1.0.0",
  availability: "available",
  required: false,
  dependsOn: ["inventory"],
  integratesWith: ["purchasing", "production", "quality"],
  uses: ["catalog"],
  permissions: PERMISSIONS.filter((permission) =>
    permission.startsWith("warehouse."),
  ),
  limits: [],
});
