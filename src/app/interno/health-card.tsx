import Link from "next/link";
import { formatDateTime } from "@/lib";
import type { CheckState, Health } from "@/platform/ops";
const CHECK_LABELS: Record<keyof Health["checks"], string> = {
  database: "Base de datos",
  worker: "Worker de la cola",
  queue: "Cola de trabajos",
  backup: "Respaldo diario",
  errors: "Errores del servidor",
  storage: "Almacenamiento de archivos",
};
const STATE_TEXT: Record<CheckState, string> = {
  ok: "Correcto",
  falla: "Falla",
  sin_configurar: "Sin configurar",
};
const STATE_CLASS: Record<CheckState, string> = {
  ok: "text-success",
  falla: "text-destructive",
  sin_configurar: "text-muted-foreground",
};
export function HealthCard({
  health,
  at,
  showMonitoringLink,
}: {
  health: Health;
  at: Date;
  showMonitoringLink: boolean;
}) {
  return (
    <section
      aria-labelledby="instalacion"
      className="rounded-xl border bg-card"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b p-4 sm:px-5">
        <h2 id="instalacion" className="font-medium">
          Instalación
        </h2>
        <p className="text-sm text-muted-foreground">
          Consultado el {formatDateTime(at)}
        </p>
      </div>
      <dl className="divide-y">
        {(Object.keys(CHECK_LABELS) as (keyof Health["checks"])[]).map(
          (check) => (
            <div
              key={check}
              className="flex items-center justify-between gap-3 p-4 sm:px-5"
            >
              <dt>{CHECK_LABELS[check]}</dt>
              <dd
                className={`font-medium ${STATE_CLASS[health.checks[check]]}`}
              >
                {STATE_TEXT[health.checks[check]]}
              </dd>
            </div>
          ),
        )}
      </dl>
      {showMonitoringLink && (
        <p className="border-t p-4 text-sm sm:px-5">
          <Link
            href="/interno/monitoreo"
            className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-0"
          >
            Ver CPU, red, memoria y disco del servidor
          </Link>
        </p>
      )}
    </section>
  );
}
