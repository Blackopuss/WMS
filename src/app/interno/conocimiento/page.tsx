import { BookOpen, ChevronRight } from "lucide-react";
import Form from "next/form";
import Link from "next/link";

import { EmptyState, PageContainer, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib";
import {
  KB_CATEGORIES,
  KB_CATEGORY_LABELS,
  isKbCategory,
  isKbStatusFilter,
  listArticles,
} from "@/platform/knowledge";
import { requireStaff } from "@/platform/staff";

import { FilterSelect } from "../../(app)/inventario/filter-select";
import { Pager } from "../pager";
import { KbStatusBadge } from "./article-ui";

const STATUS_OPTIONS = [
  { id: "PUBLISHED", name: "Publicados" },
  { id: "DRAFT", name: "Borradores" },
  { id: "ARCHIVED", name: "Archivados" },
  { id: "all", name: "Todos" },
];

export default async function ConocimientoPage({
  searchParams,
}: PageProps<"/interno/conocimiento">) {
  const staff = await requireStaff("console.kb.read");
  const manages = staff.can("console.kb.manage");
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const category = isKbCategory(params.categoria) ? params.categoria : null;
  const status =
    manages && isKbStatusFilter(params.estado) ? params.estado : "active";
  const requested = Number(
    typeof params.pagina === "string" ? params.pagina : "1",
  );
  const list = await listArticles(staff.userId, {
    search,
    category,
    status,
    page: Number.isFinite(requested) ? requested : 1,
  });
  const href = (page: number) => {
    const query = new URLSearchParams();
    if (search) query.set("q", search);
    if (category) query.set("categoria", category);
    if (status !== "active") query.set("estado", status);
    if (page > 1) query.set("pagina", String(page));
    const text = query.toString();
    return `/interno/conocimiento${text ? `?${text}` : ""}`;
  };
  const filtered = search !== "" || category !== null || status !== "active";

  return (
    <PageContainer>
      <title>Conocimiento · Consola interna</title>
      <PageHeader
        title="Conocimiento"
        actions={
          manages ? (
            <Button asChild>
              <Link href="/interno/conocimiento/nuevo">Nuevo artículo</Link>
            </Button>
          ) : undefined
        }
      />
      <Form
        action="/interno/conocimiento"
        className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
      >
        <div className="space-y-2 sm:w-72">
          <Label htmlFor="q">Buscar</Label>
          <Input
            id="q"
            name="q"
            type="search"
            defaultValue={search}
            autoComplete="off"
            maxLength={100}
          />
        </div>
        <FilterSelect
          id="categoria"
          name="categoria"
          label="Categoría"
          value={category ?? ""}
          allLabel="Todas las categorías"
          options={KB_CATEGORIES.map((each) => ({
            id: each,
            name: KB_CATEGORY_LABELS[each],
          }))}
          className="sm:max-w-72"
        />
        {manages && (
          <FilterSelect
            id="estado"
            name="estado"
            label="Estado"
            value={status === "active" ? "" : status}
            allLabel="Publicados y borradores"
            options={STATUS_OPTIONS}
            className="sm:max-w-64"
          />
        )}
        <Button type="submit" variant="outline">
          Buscar
        </Button>
      </Form>

      {list.rows.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Sin artículos"
          description={
            filtered
              ? "No hay artículos con esa búsqueda o esos filtros."
              : "Aquí aparecen las respuestas que el personal documenta."
          }
        />
      ) : (
        <section aria-label="Artículos" className="rounded-xl border bg-card">
          <ul className="divide-y">
            {list.rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/interno/conocimiento/${row.id}`}
                  className="flex min-h-16 items-center gap-3 p-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-5"
                >
                  <span className="min-w-0 flex-1 space-y-1.5">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {manages && <KbStatusBadge status={row.status} />}
                      <span className="text-sm font-medium [overflow-wrap:anywhere]">
                        {row.title}
                      </span>
                    </span>
                    <span className="block text-sm [overflow-wrap:anywhere] text-muted-foreground">
                      {KB_CATEGORY_LABELS[row.category]} · {row.key} ·
                      Actualizado el {formatDateTime(row.updatedAt)}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="ml-auto size-4 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            label="Páginas de artículos"
            page={list.page}
            pages={list.pages}
            href={href}
          />
        </section>
      )}
    </PageContainer>
  );
}
