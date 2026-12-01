import { ChevronLeft } from "lucide-react";
import Link from "next/link";

import { PageContainer, PageHeader } from "@/components/states";
import { KB_CATEGORIES, KB_CATEGORY_LABELS } from "@/platform/knowledge";
import { requireStaff } from "@/platform/staff";

import { createArticleAction } from "../actions";
import { ArticleForm } from "../article-form";

export default async function NuevoArticuloPage() {
  await requireStaff("console.kb.manage");
  return (
    <PageContainer>
      <title>Nuevo artículo · Consola interna</title>
      <Link
        href="/interno/conocimiento"
        className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Conocimiento
      </Link>
      <PageHeader title="Nuevo artículo" />
      <ArticleForm
        mode="new"
        action={createArticleAction}
        categories={KB_CATEGORIES.map((category) => ({
          value: category,
          label: KB_CATEGORY_LABELS[category],
        }))}
        initial={{ title: "", category: "", body: "" }}
      />
    </PageContainer>
  );
}
