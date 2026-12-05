import { ChevronLeft, CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { NoAccessState, PageContainer, PageHeader } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatStorageSize } from "@/lib";
import { moduleRegistry } from "@/modules/registry";
import { getAccess } from "@/platform/authorization";
import {
  CONTACT_EMAIL,
  getPlanOverview,
  renewalDaysLeft,
  renewalText,
  usageLevel,
  usagePercent,
  type PlanModule,
} from "@/platform/billing";

export const metadata: Metadata = { title: "Mi plan" };

const LEVEL_TEXT = {
  ok: null,
  high: "Ya usas más del 80% de tu cupo.",
  almost: "Ya usas más del 90% de tu cupo.",
  full: "Llegaste al límite de tu plan. Para agregar más, pide un nivel mayor.",
} as const;

const BAR_COLOR = {
  ok: "bg-primary",
  high: "bg-warning",
  almost: "bg-warning",
  full: "bg-destructive",
} as const;

/** One quota: «84 de 100», a bar and a warning near the limit. */
function Quota({
  id,
  title,
  used,
  limit,
  detail,
  format = (value) => value.toLocaleString("es-MX"),
}: {
  id: string;
  title: string;
  used: number;
  limit: number | null;
  detail?: string;
  /** How an amount is said (the storage, in KB, MB or GB). */
  format?: (value: number) => string;
}) {
  const level = usageLevel(used, limit);
  const warning = LEVEL_TEXT[level];
  return (
    <div className="rounded-xl border bg-card p-4 sm:p-5">
      <h3 id={id} className="text-sm font-medium text-muted-foreground">
        {title}
      </h3>
      {limit === null ? (
        <p className="mt-1 font-medium">Sin cupo asignado todavía</p>
      ) : (
        <>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
            {format(used)}{" "}
            <span className="text-base font-normal text-muted-foreground">
              de {format(limit)}
            </span>
          </p>
          <div
            role="progressbar"
            aria-labelledby={id}
            aria-valuemin={0}
            aria-valuemax={limit}
            aria-valuenow={Math.min(used, limit)}
            aria-valuetext={`${format(used)} de ${format(limit)}`}
            className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={`h-full rounded-full ${BAR_COLOR[level]}`}
              style={{ width: `${usagePercent(used, limit)}%` }}
            />
          </div>
        </>
      )}
      {detail && <p className="mt-2 text-sm text-muted-foreground">{detail}</p>}
      {warning && (
        <p className="mt-2 flex items-start gap-1.5 text-sm">
          <CircleAlert
            aria-hidden="true"
            className={`mt-0.5 size-4 shrink-0 ${level === "full" ? "text-destructive" : "text-warning"}`}
          />
          {warning}
        </p>
      )}
    </div>
  );
}

function moduleNote(module: PlanModule): string {
  if (module.state === "unavailable") return "Próximamente.";
  if (module.state === "available") return "No incluido en tu plan.";
  if (module.state === "read_only" && module.waitingFor.length > 0) {
    return `Solo lectura mientras ${module.waitingFor.join(" y ")} no ${module.waitingFor.length === 1 ? "esté vigente" : "estén vigentes"}: puedes consultar y exportar su información.`;
  }
  if (module.state === "read_only") {
    return "Solo lectura: puedes consultar y exportar su información.";
  }
  if (module.validUntil) {
    return `Activo hasta el ${formatDate(module.validUntil)}.`;
  }
  // An active module says nothing more: its badge already says «Activo».
  return module.required ? "Base de tu empresa." : "";
}

/** «Mi plan» (MOD-10): quotas, modules and validity of the company. */
export default async function PlanPage() {
  const access = await getAccess();
  const back = (
    <Link
      href="/configuracion"
      className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <ChevronLeft aria-hidden="true" className="size-4" />
      Configuración
    </Link>
  );
  if (!access.can("platform.plan.read")) {
    return (
      <PageContainer>
        {back}
        <NoAccessState
          title="No tienes acceso al plan"
          description="Solo el titular y los administradores pueden ver el plan de la empresa."
        />
      </PageContainer>
    );
  }

  const plan = await getPlanOverview(moduleRegistry, access.organization.id);
  // Plans are paid by transfer and activated by platform staff; the
  // titular asks for it (the online purchase was removed).
  const owner = access.organization.isOwner;
  const renewHint = owner
    ? `Para renovarlo escríbenos a ${CONTACT_EMAIL}: lo activamos al confirmar el pago.`
    : "El titular puede pedir la renovación.";
  const { products, seats, storage } = plan;
  const daysLeft =
    plan.status === "active" ? renewalDaysLeft(plan.validUntil) : null;
  const pending =
    seats.pendingInvitations === 0
      ? undefined
      : seats.pendingInvitations === 1
        ? "Incluye 1 invitación pendiente."
        : `Incluye ${seats.pendingInvitations} invitaciones pendientes.`;

  return (
    <PageContainer>
      {back}
      <PageHeader
        title="Mi plan"
        description="Lo que tu empresa tiene contratado y cuánto está usando."
      />
      {!owner && (
        <p className="text-sm text-muted-foreground">
          El plan es de toda la empresa: lo contrata el titular y todo el equipo
          usa el mismo plan.
        </p>
      )}

      {daysLeft !== null && plan.validUntil && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm sm:p-5"
        >
          <CircleAlert
            aria-hidden="true"
            className={`mt-0.5 size-4 shrink-0 ${daysLeft === 0 ? "text-destructive" : "text-warning"}`}
          />
          <p>
            {renewalText(daysLeft, plan.validUntil)} {renewHint}
          </p>
        </div>
      )}

      {plan.status === "read_only" && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border bg-card p-4 text-sm sm:p-5"
        >
          <CircleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-destructive"
          />
          <p>
            <span className="font-medium">Tu plan ya no está vigente.</span> Tu
            información sigue intacta: puedes consultarla y exportarla, pero no
            registrar cambios. {renewHint}
          </p>
        </div>
      )}
      {plan.paymentNotice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border bg-card p-4 text-sm sm:p-5"
        >
          <CircleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-warning"
          />
          <p>
            Tenemos un pago pendiente de tu plan. Todo sigue funcionando; ponte
            al corriente para evitar que pase a solo lectura.
          </p>
        </div>
      )}
      {!plan.hasPlan && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border bg-card p-4 text-sm sm:p-5"
        >
          <CircleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-warning"
          />
          <p>
            Tu empresa todavía no tiene un plan activo; mientras tanto no se
            pueden agregar productos ni personas.{" "}
            {owner
              ? `Escríbenos a ${CONTACT_EMAIL} para contratarlo.`
              : "El titular puede contratarlo."}
          </p>
        </div>
      )}

      <section aria-labelledby="vigencia" className="space-y-3">
        <h2 id="vigencia" className="text-lg font-semibold">
          Vigencia
        </h2>
        <p className="rounded-xl border bg-card p-4 font-medium sm:p-5">
          {!plan.hasPlan
            ? "Sin plan activo"
            : plan.status === "read_only"
              ? "Venció: solo lectura y exportación"
              : plan.validUntil
                ? `Vigente hasta el ${formatDate(plan.validUntil)}`
                : "Sin fecha de término"}
        </p>
      </section>

      <section aria-labelledby="cupos" className="space-y-3">
        <h2 id="cupos" className="text-lg font-semibold">
          Cupos
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Quota
            id="cupo-productos"
            title="Productos activos"
            used={products.used + products.reserved}
            limit={products.limit}
            detail={
              products.reserved > 0
                ? `Incluye ${products.reserved} reservados por una importación en curso.`
                : "Cada producto activo ocupa un lugar; sus piezas, presentaciones y ubicaciones no."
            }
          />
          <Quota
            id="cupo-usuarios"
            title="Usuarios"
            used={seats.members + seats.pendingInvitations}
            limit={seats.limit}
            detail={
              pending ?? "Una persona ocupa un lugar aunque tenga varios roles."
            }
          />
          <Quota
            id="cupo-archivos"
            title="Archivos"
            used={storage.used + storage.reserved}
            limit={storage.limit}
            format={formatStorageSize}
            detail="Fotos de evidencia y archivos que se suben para importar."
          />
        </div>
      </section>

      <section aria-labelledby="modulos" className="space-y-3">
        <h2 id="modulos" className="text-lg font-semibold">
          Módulos
        </h2>
        <ul className="divide-y rounded-xl border bg-card">
          {plan.modules.map((module) => (
            <li
              key={module.id}
              className="flex flex-wrap items-center justify-between gap-2 p-4 sm:px-5"
            >
              <div className="min-w-0">
                <p className="font-medium">{module.name}</p>
                {moduleNote(module) && (
                  <p className="text-sm text-muted-foreground">
                    {moduleNote(module)}
                  </p>
                )}
              </div>
              {module.state === "active" ? (
                <Badge variant="success">Activo</Badge>
              ) : module.state === "read_only" ? (
                <Badge variant="warning">Solo lectura</Badge>
              ) : module.state === "available" ? (
                <Badge variant="outline">Disponible</Badge>
              ) : (
                <Badge variant="secondary">Próximamente</Badge>
              )}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          Para cambiar de nivel o agregar un módulo, el titular nos lo solicita
          y lo activamos al confirmar el pago.
        </p>
      </section>
    </PageContainer>
  );
}
