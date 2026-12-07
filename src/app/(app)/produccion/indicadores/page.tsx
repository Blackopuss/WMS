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
import {
  KPI_MAX_DAYS,
  countChange,
  durationText,
  shareChange,
  timeChange,
} from "@/modules/inventory";
import {
  getProductionIndicators,
  type ProductionKpiHeadline,
  type ProductionKpiTimes,
} from "@/modules/production";
import { getModuleAccess } from "@/platform/billing";

export const metadata: Metadata = { title: "Indicadores de producción" };

const PATH = "/produccion/indicadores";

const backClass =
  "inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

const text = (value: unknown) =>
  typeof value === "string" && value ? value.slice(0, 40) : undefined;

function timesDetail(times: ProductionKpiTimes, unit: string) {
  return times.count === 0
    ? "Sin datos en este periodo."
    : `La mitad tardó menos · 9 de cada 10, menos de ${durationText(times.p90Ms)} · ${kpiCount(times.count)} ${unit}`;
}

function comparison(
  now: ProductionKpiHeadline,
  before: ProductionKpiHeadline,
): KpiComparisonFigure[] {
  const counted = (
    key: string,
    label: string,
    of: (h: ProductionKpiHeadline) => number,
  ) => ({
    key,
    label,
    now: kpiCount(of(now)),
    before: kpiCount(of(before)),
    change: countChange(of(now), of(before)),
  });
  const shared = (
    key: string,
    label: string,
    of: (h: ProductionKpiHeadline) => string | null,
  ) => ({
    key,
    label,
    now: kpiPercent(of(now)),
    before: kpiPercent(of(before)),
    change: shareChange(of(now), of(before)),
  });
  return [
    counted("closed", "Órdenes cerradas", (h) => h.closed),
    shared("complete", "Completas", (h) => h.completeShare),
    shared("onTime", "A tiempo", (h) => h.onTimeShare),
    shared(
      "completeOnTime",
      "Completas y a tiempo",
      (h) => h.completeOnTimeShare,
    ),
    counted("cancelled", "Órdenes canceladas", (h) => h.cancelled),
    counted("reports", "Reportes de producción", (h) => h.reports),
    counted("scraps", "Registros de merma de material", (h) => h.scraps),
    {
      key: "releaseToClose",
      label: "De liberar a cerrar (mediana)",
      now: durationText(now.releaseToClose.medianMs),
      before: durationText(before.releaseToClose.medianMs),
      change: timeChange(
        now.releaseToClose.medianMs,
        before.releaseToClose.medianMs,
      ),
    },
  ];
}

export default async function IndicadoresDeProduccionPage({
  searchParams,
}: PageProps<"/produccion/indicadores">) {
  const access = await getModuleAccess();
  const back = (
    <Link href="/produccion" className={backClass}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      Producción
    </Link>
  );
  if (!access.can("analytics.production.read")) {
    return (
      <PageContainer>
        {back}
        <NoAccessState />
      </PageContainer>
    );
  }
  const moduleState = access.moduleState("production");
  if (moduleState === "none") {
    return (
      <PageContainer>
        {back}
        <NoModuleState module="Producción" />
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
  const kpi = await getProductionIndicators(
    { organizationId: access.organization.id, userId: access.user.id },
    {
      preset: text(params.periodo),
      from: text(params.desde),
      to: text(params.hasta),
      facilityId: text(params.almacen),
    },
  );
  const seesQuality =
    access.can("analytics.quality.read") &&
    access.moduleState("quality") !== "none";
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
  const costs = kpi.producedValue !== undefined;

  return (
    <PageContainer>
      {back}
      {moduleState === "read_only" && <ReadOnlyNotice module="Producción" />}
      <PageHeader title="Indicadores de producción" />
      <p className="-mt-2 text-sm text-muted-foreground">
        {kpi.facility.name} · del {kpiDayText(kpi.period.from)} al{" "}
        {kpiDayText(kpi.period.to)}
      </p>
      {seesQuality && (
        <div className="-mt-2 flex flex-wrap gap-x-6 text-sm">
          <Link
            href="/calidad/indicadores"
            className={`inline-flex min-h-11 items-center ${kpiTextLink}`}
          >
            Indicadores de calidad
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

      <section aria-labelledby="kpi-ordenes" className="space-y-3">
        <h2 id="kpi-ordenes" className="text-lg font-semibold">
          Órdenes cerradas
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiRate
            title="Completas"
            share={head.completeShare}
            detail={`${kpiCount(head.complete)} de ${kpiCount(head.closed)} cerradas`}
          />
          <KpiRate
            title="A tiempo"
            share={head.onTimeShare}
            detail={`${kpiCount(head.onTime)} de ${kpiCount(head.withDueDay)} con día de entrega`}
          />
          <KpiRate
            title="Completas y a tiempo"
            share={head.completeOnTimeShare}
            detail={`${kpiCount(head.completeOnTime)} de ${kpiCount(head.withDueDay)} con día de entrega`}
          />
          <KpiFigure
            title="De liberar a cerrar"
            value={durationText(head.releaseToClose.medianMs)}
            detail={timesDetail(head.releaseToClose, "órdenes")}
          />
          <KpiFigure
            title="De liberar al primer reporte"
            value={durationText(head.releaseToStart.medianMs)}
            detail={timesDetail(head.releaseToStart, "órdenes")}
          />
          <KpiFigure
            title="Canceladas"
            value={kpiCount(head.cancelled)}
            detail="Órdenes canceladas en el periodo"
          />
        </div>
      </section>

      <section aria-labelledby="kpi-producido" className="space-y-3">
        <h2 id="kpi-producido" className="text-lg font-semibold">
          Lo producido
        </h2>
        <p className="text-sm text-muted-foreground">
          {kpiCount(head.reports)} {head.reports === 1 ? "reporte" : "reportes"}{" "}
          en el periodo
          {costs && ` · ${kpi.producedValue} a costo`}. Rendimiento: buenas
          entre buenas y malas.
        </p>
        {kpi.products.length === 0 ? (
          <KpiEmpty>No se reportó producción en este periodo.</KpiEmpty>
        ) : (
          <KpiScrollTable label="Lo producido por producto">
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead className="text-right">Reportes</TableHead>
                <TableHead className="text-right">Buenas</TableHead>
                <TableHead className="text-right">Malas</TableHead>
                <TableHead className="text-right">Rendimiento</TableHead>
                {costs && <TableHead className="text-right">Valor</TableHead>}
                {costs && (
                  <TableHead className="text-right">Costo por unidad</TableHead>
                )}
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
                    {kpiCount(row.reports)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.goodText}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.badText}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiPercent(row.yieldShare)}
                  </TableCell>
                  {costs && (
                    <TableCell className="text-right tabular-nums">
                      {row.value}
                      {row.costUnknown && (
                        <span className="block text-xs text-muted-foreground">
                          Algo entró sin costo
                        </span>
                      )}
                    </TableCell>
                  )}
                  {costs && (
                    <TableCell className="text-right tabular-nums">
                      {row.unitCost ?? "—"}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </KpiScrollTable>
        )}
      </section>

      <section aria-labelledby="kpi-merma" className="space-y-3">
        <h2 id="kpi-merma" className="text-lg font-semibold">
          Merma de material
        </h2>
        <p className="text-sm text-muted-foreground">
          {kpiCount(head.scraps)} {head.scraps === 1 ? "registro" : "registros"}{" "}
          en el periodo
          {costs && ` · ${kpi.scrapValue} a costo`}. Porcentaje: merma entre lo
          consumido más la merma.
        </p>
        {kpi.scrap.length > 0 && (
          <KpiScrollTable label="Merma de material">
            <TableHeader>
              <TableRow>
                <TableHead>Material</TableHead>
                <TableHead className="text-right">Registros</TableHead>
                <TableHead className="text-right">Merma</TableHead>
                <TableHead className="text-right">Consumido</TableHead>
                <TableHead className="text-right">Porcentaje</TableHead>
                {costs && <TableHead className="text-right">Valor</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {kpi.scrap.map((row) => (
                <TableRow key={row.productId}>
                  <TableCell className="min-w-48">
                    {row.name}
                    <span className="block text-xs text-muted-foreground">
                      {row.sku}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiCount(row.records)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.scrapText}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.consumedText}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiPercent(row.scrapShare)}
                  </TableCell>
                  {costs && (
                    <TableCell className="text-right tabular-nums">
                      {row.value}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </KpiScrollTable>
        )}
      </section>

      <section aria-labelledby="kpi-receta" className="space-y-3">
        <h2 id="kpi-receta" className="text-lg font-semibold">
          Material contra receta
        </h2>
        <p className="text-sm text-muted-foreground">
          De las órdenes cerradas: lo que la receta pide para las buenas contra
          lo que se usó (consumido más merma). 100 % es justo lo de la receta;
          menos, se usó de más.
        </p>
        {kpi.materials.length === 0 ? (
          <KpiEmpty>No se cerraron órdenes en este periodo.</KpiEmpty>
        ) : (
          <KpiScrollTable label="Material contra receta">
            <TableHeader>
              <TableRow>
                <TableHead>Material</TableHead>
                <TableHead className="text-right">Receta</TableHead>
                <TableHead className="text-right">Usado</TableHead>
                <TableHead className="text-right">Rendimiento</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {kpi.materials.map((row) => (
                <TableRow key={row.productId}>
                  <TableCell className="min-w-48">
                    {row.name}
                    <span className="block text-xs text-muted-foreground">
                      {row.sku}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.recipeText}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.usedText}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiPercent(row.yieldShare)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </KpiScrollTable>
        )}
      </section>

      <section aria-labelledby="kpi-areas" className="space-y-3">
        <h2 id="kpi-areas" className="text-lg font-semibold">
          Por área
        </h2>
        {kpi.areas.length === 0 ? (
          <KpiEmpty>Sin órdenes, reportes ni merma en este periodo.</KpiEmpty>
        ) : (
          <KpiScrollTable label="Indicadores por área">
            <TableHeader>
              <TableRow>
                <TableHead>Área</TableHead>
                <TableHead className="text-right">Órdenes cerradas</TableHead>
                <TableHead className="text-right">Reportes</TableHead>
                <TableHead className="text-right">Registros de merma</TableHead>
                <TableHead className="text-right">
                  De liberar a cerrar
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {kpi.areas.map((row) => (
                <TableRow key={row.areaId}>
                  <TableCell className="min-w-40">{row.name}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiCount(row.closed)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiCount(row.reports)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {kpiCount(row.scraps)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {durationText(row.medianReleaseToCloseMs)}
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
