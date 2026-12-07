import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import {
  KpiComparison,
  KpiEmpty,
  KpiFigure,
  KpiNotices,
  KpiPeriodFilters,
  KpiRate,
  KpiScrollTable,
  kpiCount,
  kpiDayText,
  kpiPercent,
  kpiTextLink,
  type KpiComparisonFigure,
} from "@/components/kpi-blocks";
import {
  NoAccessState,
  LapsedModuleState,
  NoModuleState,
  PageContainer,
  PageHeader,
  ReadOnlyNotice,
} from "@/components/states";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib";
import {
  KPI_MAX_DAYS,
  countChange,
  durationText,
  shareChange,
  timeChange,
} from "@/modules/inventory";
import {
  getQualityIndicators,
  type QualityKpiHeadline,
  type QualityKpiTimes,
} from "@/modules/quality";
import { producedOrigin } from "@/modules/registry";
import { getModuleAccess } from "@/platform/billing";

export const metadata: Metadata = { title: "Indicadores de calidad" };

const PATH = "/calidad/indicadores";

const backClass =
  "inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

const text = (value: unknown) =>
  typeof value === "string" && value ? value.slice(0, 40) : undefined;

function timesDetail(times: QualityKpiTimes) {
  return times.count === 0
    ? "Sin datos en este periodo."
    : `La mitad tardó menos · 9 de cada 10, menos de ${durationText(times.p90Ms)} · ${kpiCount(times.count)} verificaciones`;
}

function comparison(
  now: QualityKpiHeadline,
  before: QualityKpiHeadline,
): KpiComparisonFigure[] {
  return [
    {
      key: "decided",
      label: "Verificaciones decididas",
      now: kpiCount(now.decided),
      before: kpiCount(before.decided),
      change: countChange(now.decided, before.decided),
    },
    {
      key: "firstPass",
      label: "Aprobadas a la primera",
      now: kpiPercent(now.firstPassShare),
      before: kpiPercent(before.firstPassShare),
      change: shareChange(now.firstPassShare, before.firstPassShare),
    },
    {
      key: "withDefects",
      label: "Con defectos",
      now: kpiCount(now.withDefects),
      before: kpiCount(before.withDefects),
      change: countChange(now.withDefects, before.withDefects),
    },
    {
      key: "startToDecision",
      label: "De iniciar a decidir (mediana)",
      now: durationText(now.startToDecision.medianMs),
      before: durationText(before.startToDecision.medianMs),
      change: timeChange(
        now.startToDecision.medianMs,
        before.startToDecision.medianMs,
      ),
    },
  ];
}

export default async function IndicadoresDeCalidadPage({
  searchParams,
}: PageProps<"/calidad/indicadores">) {
  const access = await getModuleAccess();
  const back = (
    <Link href="/calidad/verificaciones" className={backClass}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      Verificaciones
    </Link>
  );
  if (!access.can("analytics.quality.read")) {
    return (
      <PageContainer>
        {back}
        <NoAccessState />
      </PageContainer>
    );
  }
  const moduleState = access.moduleState("quality");
  if (moduleState === "none") {
    return (
      <PageContainer>
        {back}
        <NoModuleState module="Calidad" />
      </PageContainer>
    );
  }
  const analytics = access.moduleState("analytics");
  if (analytics !== "active") {
    return (
      <PageContainer>
        {back}
        {analytics === "none" ? (
          <NoModuleState module="Analítica" />
        ) : (
          <LapsedModuleState module="Analítica" />
        )}
      </PageContainer>
    );
  }
  const params = await searchParams;
  const kpi = await getQualityIndicators(
    { organizationId: access.organization.id, userId: access.user.id },
    {
      preset: text(params.periodo),
      from: text(params.desde),
      to: text(params.hasta),
      facilityId: text(params.almacen),
    },
    producedOrigin,
  );
  const seesProduction =
    access.can("analytics.production.read") &&
    access.moduleState("production") !== "none";
  const head = kpi.headline;
  const notices: string[] = [];
  if (kpi.period.clipped) {
    notices.push(
      `El periodo puede tener hasta ${KPI_MAX_DAYS} días: se muestran los últimos ${KPI_MAX_DAYS}.`,
    );
  }
  if (kpi.truncated) {
    notices.push(
      "Hubo más registros de los que caben en este reporte: algunas cifras están incompletas. Elige un periodo más corto.",
    );
  }
  const timeZone = access.organization.timeZone;

  return (
    <PageContainer>
      {back}
      {moduleState === "read_only" && <ReadOnlyNotice module="Calidad" />}
      <PageHeader title="Indicadores de calidad" />
      <p className="-mt-2 text-sm text-muted-foreground">
        {kpi.facility.name} · del {kpiDayText(kpi.period.from)} al{" "}
        {kpiDayText(kpi.period.to)}
      </p>
      {seesProduction && (
        <div className="-mt-2 flex flex-wrap gap-x-6 text-sm">
          <Link
            href="/produccion/indicadores"
            className={`inline-flex min-h-11 items-center ${kpiTextLink}`}
          >
            Indicadores de producción
          </Link>
        </div>
      )}
      <KpiPeriodFilters
        path={PATH}
        period={kpi.period}
        facilities={kpi.facilities}
        facilityId={kpi.facility.id}
      />
      <KpiNotices notices={notices} />

      {kpi.previous && (
        <KpiComparison
          figures={comparison(head, kpi.previous)}
          previous={kpi.previous.period}
        />
      )}

      <section aria-labelledby="kpi-verificaciones" className="space-y-3">
        <h2 id="kpi-verificaciones" className="text-lg font-semibold">
          Verificaciones
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiRate
            title="Aprobadas a la primera"
            share={head.firstPassShare}
            detail={`${kpiCount(head.firstPass)} de ${kpiCount(head.decided)} decididas, sin rechazos ni faltantes`}
          />
          <KpiFigure
            title="Con defectos"
            value={kpiCount(head.withDefects)}
            detail="Verificaciones con al menos un defecto"
          />
          <KpiFigure
            title="Abiertas ahora"
            value={kpiCount(kpi.open.count)}
            detail={
              kpi.open.oldestAt
                ? `La más antigua desde ${formatDateTime(kpi.open.oldestAt, timeZone)}`
                : "No hay verificaciones abiertas"
            }
          />
          <KpiFigure
            title="De iniciar a decidir"
            value={durationText(head.startToDecision.medianMs)}
            detail={timesDetail(head.startToDecision)}
          />
          <KpiFigure
            title="De reportar a decidir"
            value={durationText(head.reportToDecision.medianMs)}
            detail={
              head.reportToDecision.count === 0
                ? "Solo lo producido. Sin datos en este periodo."
                : `Solo lo producido · ${timesDetail(head.reportToDecision)}`
            }
          />
        </div>
      </section>

      <section aria-labelledby="kpi-origen" className="space-y-3">
        <h2 id="kpi-origen" className="text-lg font-semibold">
          Por origen
        </h2>
        {head.byOrigin.length === 0 ? (
          <KpiEmpty>No se decidieron verificaciones en este periodo.</KpiEmpty>
        ) : (
          <KpiScrollTable label="Verificaciones por origen">
            <TableHeader>
              <TableRow>
                <TableHead>Origen</TableHead>
                <TableHead className="text-right">Decididas</TableHead>
                <TableHead className="text-right">A la primera</TableHead>
                <TableHead className="text-right">Porcentaje</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {head.byOrigin.map((row) => (
                <TableRow key={row.origin}>
                  <TableCell className="min-w-48">{row.label}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiCount(row.decided)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiCount(row.firstPass)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiPercent(row.firstPassShare)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </KpiScrollTable>
        )}
      </section>

      <section aria-labelledby="kpi-productos" className="space-y-3">
        <h2 id="kpi-productos" className="text-lg font-semibold">
          Por producto
        </h2>
        <p className="text-sm text-muted-foreground">
          No aprobado: rechazado, dañado, en cuarentena, en restauración o
          faltante.
        </p>
        {kpi.products.length > 0 && (
          <KpiScrollTable label="Verificaciones por producto">
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead className="text-right">Verificaciones</TableHead>
                <TableHead className="text-right">Esperado</TableHead>
                <TableHead className="text-right">Aprobado</TableHead>
                <TableHead className="text-right">No aprobado</TableHead>
                <TableHead className="text-right">
                  Porcentaje aprobado
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {kpi.products.map((row) => (
                <TableRow key={row.productId}>
                  <TableCell className="min-w-48">
                    {row.name}
                    <span className="block text-xs text-muted-foreground">
                      {row.sku}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiCount(row.decided)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.expectedText}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.approvedText}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.notApprovedText}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiPercent(row.approvedShare)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </KpiScrollTable>
        )}
      </section>

      <section aria-labelledby="kpi-defectos" className="space-y-3">
        <h2 id="kpi-defectos" className="text-lg font-semibold">
          Por defecto
        </h2>
        {kpi.defects.length === 0 ? (
          <KpiEmpty>No se registraron defectos en este periodo.</KpiEmpty>
        ) : (
          <KpiScrollTable label="Verificaciones por defecto">
            <TableHeader>
              <TableRow>
                <TableHead>Defecto</TableHead>
                <TableHead className="text-right">Verificaciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {kpi.defects.map((row) => (
                <TableRow key={row.defectId}>
                  <TableCell className="min-w-48">
                    {row.name}
                    {row.archived && (
                      <span className="block text-xs text-muted-foreground">
                        Archivado
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiCount(row.inspections)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </KpiScrollTable>
        )}
      </section>
    </PageContainer>
  );
}
