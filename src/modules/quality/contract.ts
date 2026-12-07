import { PERMISSIONS } from "@/platform/authorization";
import { defineModule } from "@/platform/billing";

export const qualityModule = defineModule({
  id: "quality",
  name: "Calidad",
  version: "0.2.0",
  availability: "available",
  required: false,
  dependsOn: ["inventory"],
  integratesWith: ["production", "purchasing", "warehouse"],
  uses: ["catalog"],
  permissions: PERMISSIONS.filter((permission) =>
    permission.startsWith("quality."),
  ),
  limits: [],
});
