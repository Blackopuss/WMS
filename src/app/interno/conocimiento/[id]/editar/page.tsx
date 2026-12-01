import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageContainer, PageHeader } from "@/components/states";
import {
  KB_CATEGORIES,
  KB_CATEGORY_LABELS,
  getArticle,
} from "@/platform/knowledge";
import { requireStaff } from "@/platform/staff";

import { saveArticleAction } from "../../actions";
import { ArticleForm } from "../../article-form";

export default async function EditarArticuloPage({
  params,
}: PageProps<"/interno/conocimiento/[id]/editar">) {
  const staff = await requireStaff("console.kb.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const article = await getArticle(staff.userId, id);
  if (!article || article.status === "ARCHIVED") notFound();
  const published = article.status === "PUBLISHED";
  return (
    <PageContainer>
      <title>{`Editar ${article.title} · Consola interna`}</title>
      <Link
        href={`/interno/conocimiento/${article.id}`}
        className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        {article.title}
      </Link>
      <PageHeader
        title="Editar artículo"
        description={
          published
            ? `Al guardar se publica la versión ${article.versionCount + 1}; la ${article.versionCount} queda en el historial.`
            : undefined
        }
      />
      <ArticleForm
        mode={published ? "published" : "draft"}
        action={saveArticleAction.bind(null, article.id)}
        categories={KB_CATEGORIES.map((category) => ({
          value: category,
          label: KB_CATEGORY_LABELS[category],
        }))}
        initial={{
          title: article.title,
          category: article.category,
          body: article.body,
        }}
        expectedVersion={published ? article.versionCount : undefined}
      />
    </PageContainer>
  );
}
