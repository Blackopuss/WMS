import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageContainer, PageHeader } from "@/components/states";
import { formatDate } from "@/lib";
import { approvalTypes, operationSettings } from "@/modules/registry";
import {
  getCompanyConfiguration,
  getCompanyHistory,
  getCompanyPlan,
  getCompanySummaryExtras,
  getCompanyUsage,
  listManualPayments,
} from "@/platform/billing";
import { requireStaff, type StaffContext } from "@/platform/staff";
import { getCompanySupport } from "@/platform/support";
import { openSupportAccess } from "@/platform/tenancy";

import { ConfigTab } from "./config-tab";
import { HistoryTab } from "./history-tab";
import { PlanTab } from "./plan-tab";
import { SupportTab } from "./support-tab";
import { SummaryTab } from "./summary-tab";
import { UsageTab } from "./usage-tab";

const TABS = [
  { key: "resumen", label: "Resumen" },
  { key: "plan", label: "Plan y pagos" },
  { key: "configuracion", label: "Configuración" },
  { key: "consumo", label: "Consumo" },
  { key: "soporte", label: "Soporte" },
  { key: "historial", label: "Historial" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function tabsFor(staff: StaffContext): TabKey[] {
  return TABS.map((tab) => tab.key).filter((key) => {
    if (key === "plan") {
      return (
        staff.can("console.plan.manage") || staff.can("console.payment.read")
      );
    }
    if (key === "configuracion")
      return staff.can("console.company.config.read");
    if (key === "historial") return staff.can("console.company.history.read");
    if (key === "soporte") return staff.can("console.sla.read");
    return true;
  });
}

export default async function EmpresaInternaPage({
  params,
  searchParams,
}: PageProps<"/interno/empresas/[id]">) {
  const staff = await requireStaff("console.company.read");
  const { id } = await params;
  const { pestana } = await searchParams;
  const allowed = tabsFor(staff);
  const tab: TabKey = allowed.includes(pestana as TabKey)
    ? (pestana as TabKey)
    : "resumen";
  const company = await getCompanyPlan(staff.userId, id);
  if (!company) notFound();
  const base = `/interno/empresas/${encodeURIComponent(company.id)}`;

  let content: React.ReactNode;
  if (tab === "plan") {
    const payments = staff.can("console.payment.read")
      ? await listManualPayments(staff.userId, company.id)
      : [];
    content = <PlanTab staff={staff} company={company} payments={payments} />;
  } else if (tab === "configuracion") {
    const configuration = await getCompanyConfiguration(
      staff.userId,
      company.id,
      operationSettings,
      company.modules,
    );
    if (!configuration) notFound();
    content = (
      <ConfigTab
        configuration={configuration}
        approvalLabels={Object.fromEntries(
          approvalTypes.map((type) => [type.key, type.label]),
        )}
      />
    );
  } else if (tab === "consumo") {
    const usage = await getCompanyUsage(staff.userId, company.id);
    if (!usage) notFound();
    content = <UsageTab company={company} usage={usage} />;
  } else if (tab === "soporte") {
    const support = await getCompanySupport(staff.userId, company.id);
    if (!support) notFound();
    content = (
      <SupportTab staff={staff} companyId={company.id} support={support} />
    );
  } else if (tab === "historial") {
    const entries = await getCompanyHistory(staff.userId, company.id);
    if (!entries) notFound();
    content = <HistoryTab entries={entries} />;
  } else {
    const [extras, support] = await Promise.all([
      getCompanySummaryExtras(staff.userId, company.id),
      openSupportAccess(company.id),
    ]);
    content = (
      <SummaryTab
        staff={staff}
        company={company}
        extras={extras}
        supportUntil={support?.until ?? null}
      />
    );
  }

  return (
    <PageContainer>
      <title>{`${company.name} · Consola interna`}</title>
      <Link
        href="/interno/empresas"
        className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Empresas
      </Link>
      <PageHeader
        title={company.name}
        description={`${company.isDemo ? "Demostración · " : ""}Empresa creada el ${formatDate(company.createdAt)}.`}
      />
      <nav aria-label="Secciones de la empresa" className="border-b">
        <ul className="-mb-px flex flex-wrap gap-x-1">
          {TABS.filter((item) => allowed.includes(item.key)).map((item) => (
            <li key={item.key}>
              <Link
                href={
                  item.key === "resumen" ? base : `${base}?pestana=${item.key}`
                }
                aria-current={item.key === tab ? "page" : undefined}
                className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
                  item.key === tab
                    ? "border-foreground text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {content}
    </PageContainer>
  );
}
