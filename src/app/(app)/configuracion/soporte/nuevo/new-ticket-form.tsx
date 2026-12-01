"use client";

import { useActionState, useRef } from "react";

import { useFocusFirstError } from "@/components/focus-first-error";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

import { createSupportTicketAction, type TicketFormState } from "../actions";

export const textAreaClass =
  "w-full min-w-0 rounded-lg border border-input bg-card px-3 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30";

export const fileInputClass =
  "block w-full min-w-0 rounded-lg border border-input bg-card text-sm file:mr-3 file:min-h-11 file:border-0 file:bg-muted file:px-3 file:font-medium focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export const ATTACHMENTS_HINT =
  "Opcional. Hasta 3 imágenes .jpg, .png o .webp; 5 MB cada una y 10 MB en total. Se guardan sin descargarse hasta pasar una revisión de seguridad.";

type Option = { value: string; label: string };

export function NewTicketForm({
  categories,
  priorities,
}: {
  categories: Option[];
  priorities: Option[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(
    createSupportTicketAction,
    {
      values: { subject: "", category: "", priority: "P3", body: "" },
      answers: 0,
    } satisfies TicketFormState,
  );
  useFocusFirstError(formRef, state);
  const errors = state.fieldErrors ?? {};

  return (
    <form
      ref={formRef}
      key={state.answers}
      action={formAction}
      noValidate
      className="max-w-xl space-y-5 rounded-xl border bg-card p-4 sm:p-5"
    >
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <FormField id="subject" label="Asunto" error={errors.subject}>
        {(control) => (
          <Input
            {...control}
            name="subject"
            defaultValue={state.values.subject}
            maxLength={120}
            autoComplete="off"
          />
        )}
      </FormField>
      <FormField
        id="category"
        label="¿De qué se trata?"
        error={errors.category}
      >
        {(control) => (
          <NativeSelect
            {...control}
            name="category"
            defaultValue={state.values.category}
          >
            <option key="" value="" disabled>
              Elige una opción
            </option>
            {categories.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <FormField
        id="priority"
        label="¿Qué tan urgente es?"
        error={errors.priority}
      >
        {(control) => (
          <NativeSelect
            {...control}
            name="priority"
            defaultValue={state.values.priority}
          >
            {priorities.map((priority) => (
              <option key={priority.value} value={priority.value}>
                {priority.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <FormField
        id="body"
        label="Cuéntanos qué pasa"
        hint="Qué intentabas hacer, qué pasó y desde cuándo. No escribas contraseñas ni códigos."
        error={errors.body}
      >
        {(control) => (
          <textarea
            {...control}
            name="body"
            defaultValue={state.values.body}
            rows={6}
            maxLength={5000}
            className={textAreaClass}
          />
        )}
      </FormField>
      <FormField
        id="attachments"
        label="Imágenes"
        hint={ATTACHMENTS_HINT}
        error={errors.attachments}
      >
        {(control) => (
          <input
            {...control}
            type="file"
            name="attachments"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className={fileInputClass}
          />
        )}
      </FormField>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Enviando…" : "Enviar ticket"}
      </Button>
    </form>
  );
}
