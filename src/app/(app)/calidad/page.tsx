import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  NoAccessState,
  NoModuleState,
  PageContainer,
} from "@/components/states";
import { getModuleAccess } from "@/platform/billing";

export const metadata: Metadata = { title: "Calidad" };

export default async function CalidadPage() {
  const access = await getModuleAccess();
  if (!access.can("quality.inspection.read")) {
    return (
      <PageContainer>
        <NoAccessState />
      </PageContainer>
    );
  }
  if (access.moduleState("quality") === "none") {
    return (
      <PageContainer>
        <NoModuleState module="Calidad" />
      </PageContainer>
    );
  }
  redirect("/calidad/verificaciones");
}
