import { Building2, ChevronRight, Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { EmptyState, PageContainer, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib";
import { moduleRegistry } from "@/modules/registry";
import {
  COMPANY_STATES,
  COMPANY_STATE_LABELS,
  isCompanySort,
  isCompanyState,
  listCompaniesForStaff,
  type CompanySort,
  type CompanySummary,
} from "@/platform/billing";
import { requireStaff } from "@/platform/staff";
import { FilterSelect } from "../../(app)/inventario/filter-select";
import { Pager } from "../pager";
function planText(company: CompanySummary, now: Date): string {
  if (company.planEnd === undefined) return "Sin plan";
  if (company.planEnd === null) return "Plan sin fecha de término";
  return company.planEnd <= now
    ? `Venció el ${formatDate(company.planEnd)}`
    : `Plan hasta el ${formatDate(company.planEnd)}`;
}
export default async function EmpresasInternoPage({
  searchParams,
}: PageProps<"/interno/empresas">) {
  const staff = await requireStaff("console.company.read");
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.slice(0, 120) : "";
  const state = isCompanyState(params.estado) ? params.estado : null;
  const moduleId =
    typeof params.modulo === "string" && moduleRegistry.has(params.modulo)
      ? params.modulo
      : null;
  const sort: CompanySort | null = isCompanySort(params.orden)
    ? params.orden
    : null;
  const requested = Number(
    typeof params.pagina === "string" ? params.pagina : "1",
  );
  const list = await listCompaniesForStaff(staff.userId, {
    search,
    state,
    module: moduleId,
    sort,
    page: Number.isFinite(requested) ? requested : 1,
  });
  const now = new Date();
  const filters = new URLSearchParams();
  if (search) filters.set("q", search);
  if (state) filters.set("estado", state);
  if (moduleId) filters.set("modulo", moduleId);
  if (sort) filters.set("orden", sort);
  const href = (page: number) => {
    const query = new URLSearchParams(filters);
    if (page > 1) query.set("pagina", String(page));
    const text = query.toString();
    return `/interno/empresas${text ? `?${text}` : ""}`;
  };
  const filtered = Boolean(search || state || moduleId);
  return (
    <PageContainer>
      <title>Empresas · Consola interna</title>
      <PageHeader title="Empresas" />
      <Form
        action="/interno/empresas"
        role="search"
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <div className="flex-1 space-y-2">
          <Label htmlFor="q">
            {list.seesContact
              ? "Buscar por nombre o correo del titular"
              : "Buscar por nombre"}
          </Label>
          <Input
            id="q"
            name="q"
            type="search"
            defaultValue={search}
            autoComplete="off"
            maxLength={120}
          />
        </div>
        <FilterSelect
          id="estado"
          name="estado"
          label="Estado"
          value={state ?? ""}
          allLabel="Todos los estados"
          options={COMPANY_STATES.map((id) => ({
            id,
            name: COMPANY_STATE_LABELS[id],
          }))}
          className="sm:max-w-60"
        />
        <FilterSelect
          id="modulo"
          name="modulo"
          label="Módulo"
          value={moduleId ?? ""}
          allLabel="Todos los módulos"
          options={moduleRegistry.available.map((module) => ({
            id: module.id,
            name: module.name,
          }))}
          className="sm:max-w-52"
        />
        <FilterSelect
          id="orden"
          name="orden"
          label="Orden"
          value={sort ?? ""}
          allLabel="Más recientes"
          options={[
            { id: "antiguas", name: "Más antiguas" },
            { id: "nombre", name: "Por nombre" },
          ]}
          className="sm:max-w-48"
        />
        <Button type="submit" variant="outline">
          <Search aria-hidden="true" data-icon="inline-start" />
          Buscar
        </Button>
      </Form>
      {filtered && (
        <p className="text-sm text-muted-foreground">
          {list.total.toLocaleString("es-MX")}{" "}
          {list.total === 1 ? "empresa" : "empresas"} ·{" "}
          <Link
            href="/interno/empresas"
            className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 sm:min-h-0"
          >
            Quitar filtros
          </Link>
        </p>
      )}

      {list.rows.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Sin resultados"
          description={
            filtered
              ? "No hay empresas con esa búsqueda o esos filtros."
              : "Todavía no hay empresas registradas."
          }
        />
      ) : (
        <section aria-label="Empresas" className="rounded-xl border bg-card">
          <ul className="divide-y">
            {list.rows.map((company) => (
              <li key={company.id}>
                <Link
                  href={`/interno/empresas/${company.id}`}
                  className="flex min-h-11 items-center gap-3 p-4 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium [overflow-wrap:anywhere]">
                      {company.name}
                    </span>
                    <span className="block text-sm [overflow-wrap:anywhere] text-muted-foreground">
                      {company.isDemo && "Demostración · "}
                      {planText(company, now)}
                      {company.ownerEmail &&
                        ` · ${company.ownerName} · ${company.ownerEmail}`}
                      {` · desde el ${formatDate(company.createdAt)}`}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-5 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            label="Páginas de empresas"
            page={list.page}
            pages={list.pages}
            href={href}
          />
        </section>
      )}
      {staff.can("console.company.export") && list.total > 0 && (
        <p>
          <a
            href={`/interno/empresas/descargar${filters.toString() ? `?${filters.toString()}` : ""}`}
            className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Descargar la lista (CSV)
          </a>
        </p>
      )}
    </PageContainer>
  );
}
