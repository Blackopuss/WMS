import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageContainer, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib";
import { KB_CATEGORY_LABELS, getArticle } from "@/platform/knowledge";
import { requireStaff } from "@/platform/staff";

import { archiveArticleAction, restoreArticleAction } from "../actions";
import { ArticleBody, DiffView, KbStatusBadge } from "../article-ui";
import { ArticleStatusButton } from "../status-buttons";

const backClass =
  "inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function ArticuloPage({
  params,
  searchParams,
}: PageProps<"/interno/conocimiento/[id]">) {
  const staff = await requireStaff("console.kb.read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const query = await searchParams;
  const compare =
    typeof query.comparar === "string" ? Number(query.comparar) : undefined;
  const article = await getArticle(staff.userId, id, { compare });
  if (!article) notFound();
  const manages = staff.can("console.kb.manage");

  return (
    <PageContainer>
      <title>{`${article.title} · Consola interna`}</title>
      <Link href="/interno/conocimiento" className={backClass}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        Conocimiento
      </Link>
      <PageHeader
        title={article.title}
        actions={
          manages && article.status !== "ARCHIVED" ? (
            <Button asChild>
              <Link href={`/interno/conocimiento/${article.id}/editar`}>
                Editar artículo
              </Link>
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <KbStatusBadge status={article.status} />
        <span className="text-sm text-muted-foreground">
          {KB_CATEGORY_LABELS[article.category]}
        </span>
      </div>
      <dl className="grid max-w-3xl gap-x-6 gap-y-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-2 sm:p-5">
        <div>
          <dt className="text-muted-foreground">Clave</dt>
          <dd className="font-mono [overflow-wrap:anywhere]">{article.key}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Versión vigente</dt>
          <dd>
            {article.versionCount > 0
              ? `${article.versionCount}`
              : "Sin publicar"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Lo creó</dt>
          <dd className="[overflow-wrap:anywhere]">
            {article.createdByName} · {formatDateTime(article.createdAt)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Último cambio</dt>
          <dd className="[overflow-wrap:anywhere]">
            {article.updatedByName} · {formatDateTime(article.updatedAt)}
          </dd>
        </div>
      </dl>
      <article
        aria-label="Contenido"
        className="max-w-3xl rounded-xl border bg-card p-4 sm:p-5"
      >
        <ArticleBody body={article.body} />
      </article>
      {manages && (
        <div className="max-w-3xl">
          {article.status === "ARCHIVED" ? (
            <ArticleStatusButton
              label="Restaurar artículo"
              action={restoreArticleAction.bind(null, article.id)}
            />
          ) : (
            <ArticleStatusButton
              label="Archivar artículo"
              action={archiveArticleAction.bind(null, article.id)}
            />
          )}
        </div>
      )}
      {article.comparison && (
        <section aria-labelledby="diferencias" className="max-w-3xl space-y-3">
          <h2 id="diferencias" className="font-medium">
            Diferencias entre la versión {article.comparison.from} y la{" "}
            {article.comparison.to}
          </h2>
          {article.comparison.lines ? (
            <DiffView lines={article.comparison.lines} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <pre className="rounded-lg border p-3 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
                {article.comparison.before}
              </pre>
              <pre className="rounded-lg border p-3 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
                {article.comparison.after}
              </pre>
            </div>
          )}
        </section>
      )}
      {article.versions.length > 0 && (
        <section
          aria-labelledby="versiones"
          className="max-w-3xl rounded-xl border bg-card"
        >
          <h2 id="versiones" className="border-b p-4 font-medium sm:px-5">
            Versiones
          </h2>
          <ul className="divide-y">
            {article.versions.map((version) => (
              <li
                key={version.number}
                className="space-y-1 p-4 text-sm sm:px-5"
              >
                <p>
                  <span className="font-medium">Versión {version.number}</span>{" "}
                  · {version.authorName} · {formatDateTime(version.createdAt)}
                </p>
                <p className="[overflow-wrap:anywhere] text-muted-foreground">
                  {version.reason}
                </p>
                {version.number > 1 && (
                  <Link
                    href={`/interno/conocimiento/${article.id}?comparar=${version.number}#diferencias`}
                    className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 sm:min-h-0"
                  >
                    Ver diferencias con la versión {version.number - 1}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageContainer>
  );
}
