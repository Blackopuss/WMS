import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib";
import {
  PROVISIONAL_NOTICE,
  SLA_CLOCK_STATE_LABELS,
  type SlaClock,
  type SlaClockState,
  type TicketSlaView,
} from "@/platform/support";

export function businessMinutesText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

const VARIANT: Record<
  SlaClockState,
  "destructive" | "warning" | "outline" | "secondary"
> = {
  breached: "destructive",
  at_risk: "warning",
  on_time: "outline",
  paused: "secondary",
  met: "outline",
  none: "secondary",
  unknown: "warning",
};

export function SlaBadge({
  state,
  prefix = "SLA",
}: {
  state: SlaClockState;
  prefix?: string;
}) {
  return (
    <Badge variant={VARIANT[state]}>
      {`${prefix}: ${SLA_CLOCK_STATE_LABELS[state].toLowerCase()}`}
    </Badge>
  );
}

export function ProvisionalBadge() {
  return <Badge variant="warning">{PROVISIONAL_NOTICE}</Badge>;
}

function ClockRow({ title, clock }: { title: string; clock: SlaClock }) {
  const detail =
    clock.stoppedAt !== null
      ? `Se detuvo el ${formatDateTime(clock.stoppedAt)}`
      : clock.state === "paused"
        ? "En pausa mientras se espera al cliente"
        : clock.dueAt
          ? `${clock.state === "breached" ? "Venció" : "Vence"} el ${formatDateTime(clock.dueAt)}`
          : "";
  return (
    <div className="space-y-1">
      <dt className="flex flex-wrap items-center gap-2 text-muted-foreground">
        {title}
        <SlaBadge state={clock.state} prefix={title} />
      </dt>
      <dd>
        {`${businessMinutesText(clock.elapsedMinutes)} hábiles de ${businessMinutesText(clock.targetMinutes)}`}
        {detail && (
          <span className="block text-muted-foreground">{detail}</span>
        )}
      </dd>
    </div>
  );
}

export function TicketSlaPanel({ sla }: { sla: TicketSlaView | null }) {
  return (
    <section
      aria-labelledby="sla"
      className="max-w-3xl space-y-3 rounded-xl border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="sla" className="font-medium">
          SLA
        </h2>
        {sla && <SlaBadge state={sla.unavailable ? "unknown" : sla.overall} />}
        {sla && !sla.contractual && <ProvisionalBadge />}
      </div>
      {sla?.unavailable ? (
        <p className="text-sm text-muted-foreground">
          {`No se puede calcular con la plantilla «${sla.templateName}»: su horario no alcanza los tiempos que pide. Corrige la plantilla.`}
        </p>
      ) : sla ? (
        <>
          <p className="text-sm text-muted-foreground">
            Plantilla: {sla.templateName}. «Esperando al cliente» y «Resuelto»
            pausan la resolución.
          </p>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <ClockRow title="Primera respuesta" clock={sla.firstResponse} />
            <ClockRow title="Resolución" clock={sla.resolution} />
          </dl>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Sin SLA: no hay contrato vigente ni plantilla por omisión.
        </p>
      )}
    </section>
  );
}
