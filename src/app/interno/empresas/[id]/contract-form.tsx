"use client";

import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";

import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

import { StepUpFields } from "../../step-up-fields";
import type { ContractFormState, ContractFormValues } from "./actions";

const FIELD_ORDER = [
  "templateId",
  "startsOn",
  "endsOn",
  "includedHours",
  "notes",
] as const;

function Alert({ tone, children }: { tone: "error" | "ok"; children: string }) {
  const Icon = tone === "error" ? CircleAlert : CircleCheck;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={
        tone === "error"
          ? "flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground"
          : "flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-foreground"
      }
    >
      <Icon
        aria-hidden="true"
        className={`mt-0.5 size-4 shrink-0 ${tone === "error" ? "text-destructive" : "text-success"}`}
      />
      {children}
    </div>
  );
}

export function ContractForm({
  idPrefix,
  action,
  initial,
  templates,
  submitLabel,
}: {
  idPrefix: string;
  action: (
    prev: ContractFormState,
    formData: FormData,
  ) => Promise<ContractFormState>;
  initial: ContractFormValues;
  templates: { id: string; label: string }[];
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {
    fieldErrors: {},
  });
  const formRef = useRef<HTMLFormElement>(null);
  const shown = state.values ?? initial;
  const attempt = JSON.stringify(state);
  const id = (field: string) => `${idPrefix}-${field}`;

  useEffect(() => {
    const first = FIELD_ORDER.find((field) => state.fieldErrors[field]);
    if (first) {
      formRef.current
        ?.querySelector<HTMLElement>(`#${idPrefix}-${first}`)
        ?.focus();
    } else if (state.stepUpError) {
      formRef.current
        ?.querySelector<HTMLElement>(
          `#${idPrefix}-${state.stepUpField === "password" ? "password" : "code"}`,
        )
        ?.focus();
    }
  }, [state, idPrefix]);

  return (
    <form ref={formRef} action={formAction} noValidate className="space-y-5">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.saved && <Alert tone="ok">Contrato guardado.</Alert>}
      <FormField
        id={id("templateId")}
        label="Plantilla de SLA"
        error={state.fieldErrors.templateId}
      >
        {(control) => (
          <NativeSelect
            {...control}
            name="templateId"
            key={`template-${attempt}`}
            defaultValue={shown.templateId}
            required
          >
            <option value="">Elige una plantilla</option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <div className="grid gap-5 sm:grid-cols-3">
        <FormField
          id={id("startsOn")}
          label="Desde"
          error={state.fieldErrors.startsOn}
        >
          {(control) => (
            <Input
              {...control}
              name="startsOn"
              type="date"
              key={`startsOn-${attempt}`}
              defaultValue={shown.startsOn}
              required
            />
          )}
        </FormField>
        <FormField
          id={id("endsOn")}
          label="Hasta (opcional)"
          error={state.fieldErrors.endsOn}
        >
          {(control) => (
            <Input
              {...control}
              name="endsOn"
              type="date"
              key={`endsOn-${attempt}`}
              defaultValue={shown.endsOn}
            />
          )}
        </FormField>
        <FormField
          id={id("includedHours")}
          label="Horas incluidas al mes (opcional)"
          error={state.fieldErrors.includedHours}
        >
          {(control) => (
            <Input
              {...control}
              name="includedHours"
              inputMode="numeric"
              autoComplete="off"
              key={`includedHours-${attempt}`}
              defaultValue={shown.includedHours}
            />
          )}
        </FormField>
      </div>
      <FormField
        id={id("notes")}
        label="Notas (opcional)"
        error={state.fieldErrors.notes}
      >
        {(control) => (
          <Input
            {...control}
            name="notes"
            autoComplete="off"
            maxLength={500}
            key={`notes-${attempt}`}
            defaultValue={shown.notes}
          />
        )}
      </FormField>
      <StepUpFields
        idPrefix={idPrefix}
        state={state}
        key={`${idPrefix}-${attempt}`}
      />
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {pending ? "Guardando…" : submitLabel}
      </Button>
    </form>
  );
}
