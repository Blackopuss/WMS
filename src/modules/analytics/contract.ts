import { PERMISSIONS } from "@/platform/authorization";
import { defineModule } from "@/platform/billing";

export const analyticsModule = defineModule({
  id: "analytics",
  name: "Analítica",
  version: "1.0.0",
  availability: "available",
  required: false,
  dependsOn: ["inventory"],
  whenLapsed: "closed",
  uses: ["catalog"],
  permissions: PERMISSIONS.filter((permission) =>
    permission.startsWith("analytics."),
  ),
  limits: [],
});
