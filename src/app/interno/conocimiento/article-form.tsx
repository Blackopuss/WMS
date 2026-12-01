"use client";

import { useActionState, useRef } from "react";

import { useFocusFirstError } from "@/components/focus-first-error";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

import { textAreaClass } from "../../(app)/configuracion/soporte/nuevo/new-ticket-form";
import type { ArticleFormState } from "./actions";

type Option = { value: string; label: string };

export type ArticleFormMode = "new" | "draft" | "published";

export function ArticleForm({
  mode,
  action,
  categories,
  initial,
  expectedRevision,
}: {
  mode: ArticleFormMode;
  action: (
    prev: ArticleFormState,
    formData: FormData,
  ) => Promise<ArticleFormState>;
  categories: Option[];
  initial: { title: string; category: string; body: string };
  expectedRevision?: number;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(action, {
    answers: 0,
  } satisfies ArticleFormState);
  useFocusFirstError(formRef, state);
  const values = state.values ?? { ...initial, reason: "" };
  return (
    <form
      ref={formRef}
      key={state.answers}
      action={formAction}
      noValidate
      className="max-w-3xl space-y-5 rounded-xl border bg-card p-4 sm:p-5"
    >
      <p className="text-sm text-muted-foreground">
        No escribas contraseñas, llaves ni datos personales de clientes: todo el
        personal puede leer los artículos.
      </p>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.done && (
        <p role="status" className="text-sm text-success">
          {state.done}
        </p>
      )}
      {expectedRevision !== undefined && (
        <input type="hidden" name="expectedRevision" value={expectedRevision} />
      )}
      <FormField id="title" label="Título" error={state.fieldErrors?.title}>
        {(control) => (
          <Input
            {...control}
            name="title"
            defaultValue={values.title ?? ""}
            maxLength={160}
            autoComplete="off"
          />
        )}
      </FormField>
      <FormField
        id="category"
        label="Categoría"
        error={state.fieldErrors?.category}
      >
        {(control) => (
          <NativeSelect
            {...control}
            name="category"
            defaultValue={values.category ?? ""}
            className="sm:max-w-80"
          >
            <option value="">Elige una categoría</option>
            {categories.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <FormField
        id="body"
        label="Contenido"
        hint="Separa párrafos con un renglón vacío. Listas: empieza el renglón con «- » o «1. ». Enlaces: [texto](/ruta)."
        error={state.fieldErrors?.body}
      >
        {(control) => (
          <textarea
            {...control}
            name="body"
            defaultValue={values.body ?? ""}
            rows={14}
            maxLength={20000}
            className={textAreaClass}
          />
        )}
      </FormField>
      <FormField
        id="reason"
        label={mode === "published" ? "Motivo del cambio" : "Motivo (opcional)"}
        error={state.fieldErrors?.reason}
      >
        {(control) => (
          <Input
            {...control}
            name="reason"
            defaultValue={values.reason ?? ""}
            maxLength={300}
            autoComplete="off"
          />
        )}
      </FormField>
      <div className="flex flex-col gap-2 sm:flex-row">
        {mode === "published" ? (
          <Button type="submit" name="intent" value="edit" disabled={pending}>
            Publicar versión nueva
          </Button>
        ) : (
          <>
            <Button
              type="submit"
              name="intent"
              value="publish"
              disabled={pending}
            >
              Guardar y publicar
            </Button>
            <Button
              type="submit"
              name="intent"
              value="draft"
              variant="outline"
              disabled={pending}
            >
              Guardar borrador
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
