import {
  CircleAlert,
  Lock,
  PackagePlus,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";

import { Skeleton } from "./ui/skeleton";

/** Page title area used by every screen. */
/**
 * Document numbers (PS-0004, EM-0001, INC-0002…) never break at their
 * hyphen: on a phone «Empacar PS-0004 · Cliente» wrapped as «PS-» and
 * «0004» (WMS-78B).
 */
function keepCodesTogether(text: string): React.ReactNode {
  const parts = text.split(/(\b[A-Z]{1,4}-\d+\b)/);
  if (parts.length === 1) return text;
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {keepCodesTogether(title)}
        </h1>
        {description && (
          <p className="max-w-prose text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Explains why a screen is empty and what to do next. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-foreground">
        <Icon aria-hidden="true" className="size-6" />
      </span>
      <h2 className="mt-4 text-lg font-semibold">{title}</h2>
      <p className="mt-1 max-w-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/** Recoverable error with a clear next step. */
export function ErrorState({
  title = "No pudimos cargar esta sección",
  description = "Revisa tu conexión e inténtalo de nuevo. Tus datos no se modificaron.",
  action,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center rounded-xl border bg-card px-6 py-14 text-center"
    >
      <span className="grid size-12 place-items-center rounded-full bg-destructive/10 text-destructive">
        <CircleAlert aria-hidden="true" className="size-6" />
      </span>
      <h2 className="mt-4 text-lg font-semibold">{title}</h2>
      <p className="mt-1 max-w-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/** Placeholder with the shape of a page header and table while loading. */
export function LoadingState({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Cargando…</span>
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </div>
      <div className="space-y-3 rounded-xl border bg-card p-4">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}

/** Standard page padding and width. */
export function PageContainer({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 md:py-10 print:p-0">
      {children}
    </div>
  );
}

/** Shown instead of a screen the roles of the person do not allow (USR-09). */
export function NoAccessState({
  title = "No tienes acceso a esta sección",
  description = "Tu rol no incluye esta parte de la empresa. Si la necesitas, pídesela al titular o a un administrador.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl border bg-card px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
        <ShieldAlert aria-hidden="true" className="size-6" />
      </span>
      <h1 className="mt-4 text-lg font-semibold">{title}</h1>
      <p className="mt-1 max-w-sm text-muted-foreground">{description}</p>
    </div>
  );
}

/** Shown instead of a screen of a module the company does not have (MOD-05). */
export function NoModuleState({ module }: { module: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border bg-card px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-foreground">
        <PackagePlus aria-hidden="true" className="size-6" />
      </span>
      <h1 className="mt-4 text-lg font-semibold">
        {module} no está activo en tu empresa
      </h1>
      <p className="mt-1 max-w-sm text-muted-foreground">
        Tu plan actual no incluye este módulo. Las opciones están en
        Configuración › Mi plan; solo el titular puede cambiar el plan.
      </p>
    </div>
  );
}

export function LapsedModuleState({ module }: { module: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border bg-card px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
        <Lock aria-hidden="true" className="size-6" />
      </span>
      <h1 className="mt-4 text-lg font-semibold">
        El derecho de {module} venció
      </h1>
      <p className="mt-1 max-w-sm text-muted-foreground">
        Los indicadores vuelven a estar disponibles al renovarlo. Tu información
        sigue guardada; solo el titular puede renovar el plan en Configuración ›
        Mi plan.
      </p>
    </div>
  );
}

/** Notice above a screen whose module can only be consulted and exported (MOD-11). */
export function ReadOnlyNotice({ module }: { module: string }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-xl border bg-card p-4 text-sm sm:p-5"
    >
      <Lock
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-warning"
      />
      <p>
        <span className="font-medium">{module} está en solo lectura.</span> Tu
        plan ya no lo incluye en uso completo: tu información sigue aquí y
        puedes consultarla y exportarla, pero no registrar cambios hasta que el
        titular lo vuelva a contratar en Configuración › Mi plan.
      </p>
    </div>
  );
}
