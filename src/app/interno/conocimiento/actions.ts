"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  archiveArticle,
  createArticle,
  editPublishedArticle,
  publishDraft,
  restoreArticle,
  saveDraft,
  type KbField,
  type KbResult,
} from "@/platform/knowledge";
import { requireStaff } from "@/platform/staff";

export type ArticleFormState = {
  error?: string;
  fieldErrors?: Partial<Record<KbField, string>>;
  values?: Record<string, string>;
  done?: string;
  answers: number;
};

const ID = /^[0-9a-f-]{36}$/i;

function readForm(formData: FormData) {
  return {
    title: String(formData.get("title") ?? "").slice(0, 400),
    category: String(formData.get("category") ?? "").slice(0, 40),
    body: String(formData.get("body") ?? "").slice(0, 25000),
    reason: String(formData.get("reason") ?? "").slice(0, 600),
  };
}

function refused(
  prev: ArticleFormState,
  result: Exclude<KbResult, { ok: true }>,
  values: Record<string, string>,
): ArticleFormState {
  return {
    error: result.formError,
    fieldErrors: result.fieldErrors,
    values,
    answers: prev.answers + 1,
  };
}

function refresh(articleId: string) {
  revalidatePath("/interno/conocimiento");
  revalidatePath(`/interno/conocimiento/${articleId}`);
}

export async function createArticleAction(
  prev: ArticleFormState,
  formData: FormData,
): Promise<ArticleFormState> {
  const staff = await requireStaff("console.kb.manage");
  const values = readForm(formData);
  const result = await createArticle(staff.userId, {
    ...values,
    publish: formData.get("intent") === "publish",
  });
  if (!result.ok) return refused(prev, result, values);
  refresh(result.articleId);
  redirect(`/interno/conocimiento/${result.articleId}`);
}

export async function saveArticleAction(
  articleId: string,
  prev: ArticleFormState,
  formData: FormData,
): Promise<ArticleFormState> {
  const staff = await requireStaff("console.kb.manage");
  if (!ID.test(articleId)) {
    return { error: "Este artículo no existe.", answers: prev.answers + 1 };
  }
  const values = {
    ...readForm(formData),
    expectedRevision: String(formData.get("expectedRevision") ?? "").slice(
      0,
      12,
    ),
  };
  const intent = String(formData.get("intent") ?? "");
  const result =
    intent === "publish"
      ? await publishDraft(staff.userId, articleId, values)
      : intent === "edit"
        ? await editPublishedArticle(staff.userId, articleId, values)
        : await saveDraft(staff.userId, articleId, values);
  if (!result.ok) {
    refresh(articleId);
    return refused(prev, result, values);
  }
  refresh(articleId);
  if (intent === "draft") {
    return {
      done: "Se guardó el borrador.",
      values,
      answers: prev.answers + 1,
    };
  }
  redirect(`/interno/conocimiento/${articleId}`);
}

export type ArticleStatusState = { error?: string; answers: number };

export async function archiveArticleAction(
  articleId: string,
  prev: ArticleStatusState,
): Promise<ArticleStatusState> {
  const staff = await requireStaff("console.kb.manage");
  if (!ID.test(articleId)) {
    return { error: "Este artículo no existe.", answers: prev.answers + 1 };
  }
  const result = await archiveArticle(staff.userId, articleId);
  if (!result.ok) {
    return { error: result.formError, answers: prev.answers + 1 };
  }
  refresh(articleId);
  return { answers: prev.answers + 1 };
}

export async function restoreArticleAction(
  articleId: string,
  prev: ArticleStatusState,
): Promise<ArticleStatusState> {
  const staff = await requireStaff("console.kb.manage");
  if (!ID.test(articleId)) {
    return { error: "Este artículo no existe.", answers: prev.answers + 1 };
  }
  const result = await restoreArticle(staff.userId, articleId);
  if (!result.ok) {
    return { error: result.formError, answers: prev.answers + 1 };
  }
  refresh(articleId);
  return { answers: prev.answers + 1 };
}
