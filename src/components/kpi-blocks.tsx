import { CircleAlert } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

export const KPI_PRESET_OPTIONS = [
  { value: "7", label: "7 días" },
  { value: "30", label: "30 días" },
  { value: "90", label: "90 días" },
  { value: "mes", label: "Este mes" },
  { value: "anterior", label: "Mes anterior" },
] as const;

const chip =
  "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export const kpiTextLink =
  "rounded underline underline-offset-4 outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50";

export const kpiCount = (n: number) => n.toLocaleString("es-MX");
export const kpiPercent = (share: string | null) =>
  share === null ? "—" : `${share} %`;

export const kpiDayText = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export type KpiPeriodView = {
  from: string;
  to: string;
  preset: string | null;
  clipped: boolean;
};

export function kpiHref(
  path: string,
  query: Record<string, string | undefined | null>,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) search.set(key, value);
  }
  const written = search.toString();
  return written ? `${path}?${written}` : path;
}

export function KpiPeriodFilters({
  path,
  period,
  facilities,
  facilityId,
}: {
  path: string;
  period: KpiPeriodView;
  facilities: { id: string; name: string }[];
  facilityId: string;
}) {
  const almacen = facilities.length > 1 ? facilityId : undefined;
  return (
    <>
      <nav aria-label="Periodo" className="flex flex-wrap gap-2">
        {KPI_PRESET_OPTIONS.map((preset) => {
          const current = period.preset === preset.value;
          return (
            <Link
              key={preset.value}
              href={kpiHref(path, { periodo: preset.value, almacen })}
              aria-current={current ? "page" : undefined}
              className={`${chip} ${current ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
            >
              {preset.label}
            </Link>
          );
        })}
      </nav>
      <details
        open={!period.preset || undefined}
        className="rounded-xl border bg-card p-4"
      >
        <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">
          Más filtros
        </summary>
        <Form action={path} className="mt-3 flex flex-wrap items-end gap-3">
          {facilities.length > 1 && (
            <div className="min-w-48 space-y-2">
              <label htmlFor="almacen" className="text-sm font-medium">
                Almacén
              </label>
              <NativeSelect
                id="almacen"
                name="almacen"
                defaultValue={facilityId}
                key={facilityId}
              >
                {facilities.map((facility) => (
                  <option key={facility.id} value={facility.id}>
                    {facility.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          <div className="space-y-2">
            <label htmlFor="desde" className="text-sm font-medium">
              Del
            </label>
            <Input
              id="desde"
              name="desde"
              type="date"
              defaultValue={period.from}
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="hasta" className="text-sm font-medium">
              Al
            </label>
            <Input
              id="hasta"
              name="hasta"
              type="date"
              defaultValue={period.to}
            />
          </div>
          <Button type="submit" variant="outline">
            Ver
          </Button>
        </Form>
      </details>
    </>
  );
}

export function KpiNotices({ notices }: { notices: string[] }) {
  return (
    <>
      {notices.map((notice) => (
        <p
          key={notice}
          role="status"
          className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          <CircleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-warning"
          />
          {notice}
        </p>
      ))}
    </>
  );
}

export type KpiComparisonFigure = {
  key: string;
  label: string;
  now: string;
  before: string;
  change: string;
};

export function KpiComparison({
  figures,
  previous,
}: {
  figures: KpiComparisonFigure[];
  previous: { from: string; to: string };
}) {
  return (
    <section aria-labelledby="kpi-comparado" className="space-y-3">
      <h2 id="kpi-comparado" className="text-lg font-semibold">
        Comparado con el periodo anterior
      </h2>
      <p className="text-sm text-muted-foreground">
        Periodo anterior: del {kpiDayText(previous.from)} al{" "}
        {kpiDayText(previous.to)}.
      </p>
      <ul className="divide-y rounded-xl border bg-card">
        {figures.map((figure) => (
          <li
            key={figure.key}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {figure.label}
            </span>
            <span className="text-right">
              <span className="block font-semibold tabular-nums">
                {figure.now}
              </span>
              <span className="block text-sm text-muted-foreground tabular-nums">
                Antes: {figure.before}
                {figure.change && figure.change !== "—"
                  ? ` · ${figure.change}`
                  : ""}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function KpiRate({
  title,
  share,
  detail,
}: {
  title: string;
  share: string | null;
  detail: string;
}) {
  return (
    <div className="space-y-2 rounded-xl border bg-card p-4">
      <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
      <p className="text-3xl font-semibold tabular-nums">{kpiPercent(share)}</p>
      {share !== null && (
        <div aria-hidden="true" className="h-1.5 rounded-full bg-muted">
          <div
            className="h-1.5 rounded-full bg-primary"
            style={{ width: `${Math.min(100, Number(share))}%` }}
          />
        </div>
      )}
      <p className="text-sm text-muted-foreground tabular-nums">{detail}</p>
    </div>
  );
}

export function KpiFigure({
  title,
  value,
  detail,
}: {
  title: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="space-y-2 rounded-xl border bg-card p-4">
      <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
      <p className="text-3xl font-semibold tabular-nums">{value}</p>
      {detail && (
        <p className="text-sm text-muted-foreground tabular-nums">{detail}</p>
      )}
    </div>
  );
}

export function KpiScrollTable({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="w-full overflow-x-auto rounded-lg border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <table className="w-full caption-bottom text-sm">{children}</table>
    </div>
  );
}

export function KpiEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
      {children}
    </p>
  );
}
