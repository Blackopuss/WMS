import { ScrollText } from "lucide-react";
import Form from "next/form";
import Link from "next/link";

import { EmptyState, PageContainer, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib";
import {
  describePlatformAction,
  type PlatformAuditOutcome,
} from "@/platform/audit";
import {
  STAFF_ROLE_LABELS,
  isStaffRole,
  listPlatformLog,
  requireStaff,
} from "@/platform/staff";

import { FilterSelect } from "../../(app)/inventario/filter-select";
import { Pager } from "../pager";

const OUTCOMES: { id: PlatformAuditOutcome; name: string }[] = [
  { id: "SUCCESS", name: "Hecho" },
  { id: "DENIED", name: "Sin permiso" },
  { id: "FAILED", name: "Confirmación fallida" },
];

const OUTCOME_CLASS: Record<PlatformAuditOutcome, string> = {
  SUCCESS: "text-muted-foreground",
  DENIED: "text-destructive",
  FAILED: "text-destructive",
};

function isOutcome(value: unknown): value is PlatformAuditOutcome {
  return OUTCOMES.some((outcome) => outcome.id === value);
}

/**
 * Platform audit log (WMS-105, ADR 0096): what the staff did in the
 * console, refusals and failed confirmations included. Read-only; nothing
 * here can change or delete an event (the database refuses it too).
 */
export default async function BitacoraInternaPage({
  searchParams,
}: PageProps<"/interno/bitacora">) {
  const staff = await requireStaff("console.audit.read");
  const params = await searchParams;
  const outcome = isOutcome(params.resultado) ? params.resultado : null;
  const requested = Number(
    typeof params.pagina === "string" ? params.pagina : "1",
  );
  const list = await listPlatformLog(staff.userId, {
    outcome,
    page: Number.isFinite(requested) ? requested : 1,
  });
  const href = (page: number) => {
    const query = new URLSearchParams();
    if (outcome) query.set("resultado", outcome);
    if (page > 1) query.set("pagina", String(page));
    const text = query.toString();
    return `/interno/bitacora${text ? `?${text}` : ""}`;
  };

  return (
    <PageContainer>
      <title>Bitácora · Consola interna</title>
      <PageHeader title="Bitácora de plataforma" />
      <Form
        action="/interno/bitacora"
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <FilterSelect
          id="resultado"
          name="resultado"
          label="Resultado"
          value={outcome ?? ""}
          allLabel="Todos los resultados"
          options={OUTCOMES}
          className="sm:max-w-72"
        />
        <Button type="submit" variant="outline">
          Filtrar
        </Button>
      </Form>

      {list.rows.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="Sin eventos"
          description={
            outcome
              ? "No hay eventos con ese resultado."
              : "Aquí aparece lo que hace el personal en la consola."
          }
        />
      ) : (
        <section aria-label="Eventos" className="rounded-xl border bg-card">
          <ul className="divide-y">
            {list.rows.map((event) => (
              <li key={event.id} className="space-y-1 p-4 sm:px-5">
                <p className="font-medium [overflow-wrap:anywhere]">
                  {describePlatformAction(event.action)}
                  <span
                    className={`ml-2 text-sm font-normal ${OUTCOME_CLASS[event.outcome]}`}
                  >
                    {OUTCOMES.find((o) => o.id === event.outcome)?.name}
                  </span>
                </p>
                <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                  {formatDateTime(event.createdAt)} ·{" "}
                  {event.actorUserId
                    ? `${event.actorName ?? "Cuenta sin nombre"}${event.actorEmail ? ` (${event.actorEmail})` : ""}`
                    : "Línea de comandos"}
                  {event.actorRole && isStaffRole(event.actorRole)
                    ? ` · ${STAFF_ROLE_LABELS[event.actorRole]}`
                    : ""}
                  {event.organizationId && (
                    <>
                      {" · "}
                      <Link
                        href={`/interno/empresas/${event.organizationId}`}
                        className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 sm:min-h-0"
                      >
                        {event.organizationName ?? "Empresa"}
                      </Link>
                    </>
                  )}
                  {event.ipAddress ? ` · IP ${event.ipAddress}` : ""}
                </p>
                {event.reason && (
                  <p className="text-sm [overflow-wrap:anywhere]">
                    {event.reason}
                  </p>
                )}
                {event.metadata !== null &&
                  typeof event.metadata === "object" && (
                    <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                      {Object.entries(event.metadata as Record<string, unknown>)
                        .map(
                          ([key, value]) =>
                            `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`,
                        )
                        .join(" · ")}
                    </p>
                  )}
              </li>
            ))}
          </ul>
          <Pager
            label="Páginas de la bitácora"
            page={list.page}
            pages={list.pages}
            href={href}
          />
        </section>
      )}
      <p className="text-sm text-muted-foreground">
        {list.total.toLocaleString("es-MX")}{" "}
        {list.total === 1 ? "evento" : "eventos"}. Los eventos no se pueden
        cambiar ni borrar.
      </p>
    </PageContainer>
  );
}
