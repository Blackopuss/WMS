import { ChevronRight, Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";

import { EmptyState, PageContainer, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { consoleSearchSources, runConsoleSearch } from "@/platform/search";
import { requireStaff } from "@/platform/staff";

export default async function BuscarInternoPage({
  searchParams,
}: PageProps<"/interno/buscar">) {
  const staff = await requireStaff("console.dashboard.read");
  const { q } = await searchParams;
  const result = await runConsoleSearch(
    staff.userId,
    typeof q === "string" ? q : "",
    consoleSearchSources,
  );
  if (result.open) redirect(result.open);

  const total = result.groups.reduce(
    (sum, group) => sum + group.hits.length,
    0,
  );
  const help = (
    <section aria-labelledby="que-se-busca" className="max-w-2xl">
      <h2 id="que-se-busca" className="mb-2 font-medium">
        Qué puedes buscar
      </h2>
      <ul className="space-y-1 text-sm text-muted-foreground">
        {result.searchable.map((each) => (
          <li key={each.label}>
            <span className="font-medium text-foreground">{each.label}:</span>{" "}
            {each.hint}
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <PageContainer>
      <title>Buscar · Consola interna</title>
      <PageHeader title="Buscar" />
      <Form
        action="/interno/buscar"
        role="search"
        className="flex max-w-2xl flex-wrap items-end gap-2"
      >
        <div className="min-w-0 flex-1 basis-60">
          <label htmlFor="q" className="mb-1.5 block text-sm font-medium">
            Qué buscas
          </label>
          <Input
            id="q"
            name="q"
            type="search"
            defaultValue={result.query}
            key={result.query}
            maxLength={100}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            autoFocus
          />
        </div>
        <Button type="submit">
          <Search aria-hidden="true" data-icon="inline-start" />
          Buscar
        </Button>
      </Form>

      {result.query === "" ? (
        help
      ) : total === 0 ? (
        <>
          <EmptyState
            icon={Search}
            title={`Sin resultados para «${result.query}»`}
            description="Revisa cómo está escrito. Los tickets van con sus letras, como TK-0012."
          />
          {help}
        </>
      ) : (
        <div className="space-y-6">
          <p role="status" className="text-sm text-muted-foreground">
            {total === 1 ? "1 resultado" : `${total} resultados`} para «
            {result.query}»
          </p>
          {result.groups.map((group) => (
            <section
              key={group.kind}
              aria-labelledby={`grupo-${group.kind}`}
              className="rounded-xl border bg-card"
            >
              <h2
                id={`grupo-${group.kind}`}
                className="border-b p-4 font-medium sm:px-5"
              >
                {group.label}
              </h2>
              <ul className="divide-y">
                {group.hits.map((hit) => (
                  <li key={hit.id}>
                    <Link
                      href={hit.href}
                      className="flex min-h-16 items-center gap-3 p-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-5"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium [overflow-wrap:anywhere]">
                          {hit.title}
                        </span>
                        {hit.detail && (
                          <span className="block text-sm [overflow-wrap:anywhere] text-muted-foreground">
                            {hit.detail}
                          </span>
                        )}
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="ml-auto size-4 shrink-0 text-muted-foreground"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
              {group.more && (
                <p className="border-t px-4 py-2 text-sm text-muted-foreground sm:px-5">
                  {group.moreHref ? (
                    <Link
                      href={group.moreHref}
                      className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      Ver todos
                    </Link>
                  ) : (
                    "Hay más. Escribe más del nombre o el número para acotar."
                  )}
                </p>
              )}
            </section>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
