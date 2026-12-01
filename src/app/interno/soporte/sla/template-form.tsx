"use client";

import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";

import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { textAreaClass } from "../../../(app)/configuracion/soporte/nuevo/new-ticket-form";
import { StepUpFields } from "../../step-up-fields";
import type { TemplateFormState, TemplateFormValues } from "./actions";

const PRIORITIES = [
  { key: "p1", label: "P1 · Crítica" },
  { key: "p2", label: "P2 · Alta" },
  { key: "p3", label: "P3 · Media" },
  { key: "p4", label: "P4 · Baja" },
] as const;

const DAYS = [
  { value: "1", label: "Lunes" },
  { value: "2", label: "Martes" },
  { value: "3", label: "Miércoles" },
  { value: "4", label: "Jueves" },
  { value: "5", label: "Viernes" },
  { value: "6", label: "Sábado" },
  { value: "7", label: "Domingo" },
];

const FIELD_ORDER = [
  "name",
  "p1First",
  "p1Resolution",
  "p2First",
  "p2Resolution",
  "p3First",
  "p3Resolution",
  "p4First",
  "p4Resolution",
  "workDays",
  "startTime",
  "endTime",
  "timeZone",
  "holidays",
];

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

export function TemplateForm({
  action,
  initial,
  holidayHint,
  submitLabel,
}: {
  action: (
    prev: TemplateFormState,
    formData: FormData,
  ) => Promise<TemplateFormState>;
  initial: TemplateFormValues;
  holidayHint: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {
    fieldErrors: {},
  });
  const formRef = useRef<HTMLFormElement>(null);
  const shown = state.values ?? initial;
  const attempt = JSON.stringify(state);

  useEffect(() => {
    const first = FIELD_ORDER.find((field) => state.fieldErrors[field]);
    if (first) {
      formRef.current
        ?.querySelector<HTMLElement>(
          first === "workDays" ? "input[name=workDays]" : `#${first}`,
        )
        ?.focus();
    } else if (state.stepUpError) {
      formRef.current
        ?.querySelector<HTMLElement>(
          `#plantilla-${state.stepUpField === "password" ? "password" : "code"}`,
        )
        ?.focus();
    }
  }, [state]);

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      className="max-w-3xl space-y-6 rounded-xl border bg-card p-4 sm:p-5"
    >
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.saved && <Alert tone="ok">Plantilla guardada.</Alert>}
      <FormField id="name" label="Nombre" error={state.fieldErrors.name}>
        {(control) => (
          <Input
            {...control}
            name="name"
            autoComplete="off"
            maxLength={80}
            key={`name-${attempt}`}
            defaultValue={shown.name}
            required
          />
        )}
      </FormField>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">
          Tiempos en minutos hábiles
        </legend>
        <p className="text-sm text-muted-foreground">
          Un día hábil de 09:00 a 18:00 son 540 minutos.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {PRIORITIES.map((priority) => (
            <div
              key={priority.key}
              className="grid grid-cols-2 gap-3 rounded-lg border p-3"
            >
              <p className="col-span-2 text-sm font-medium">{priority.label}</p>
              {(["First", "Resolution"] as const).map((kind) => {
                const field = `${priority.key}${kind}` as const;
                return (
                  <FormField
                    key={field}
                    id={field}
                    label={
                      kind === "First" ? "Primera respuesta" : "Resolución"
                    }
                    error={state.fieldErrors[field]}
                  >
                    {(control) => (
                      <Input
                        {...control}
                        name={field}
                        inputMode="numeric"
                        autoComplete="off"
                        key={`${field}-${attempt}`}
                        defaultValue={shown.minutes[field] ?? ""}
                        required
                      />
                    )}
                  </FormField>
                );
              })}
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset
        className="space-y-3"
        aria-describedby={
          state.fieldErrors.workDays ? "workDays-error" : undefined
        }
      >
        <legend className="text-sm font-medium">Días hábiles</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DAYS.map((day) => (
            <label
              key={day.value}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input
                type="checkbox"
                name="workDays"
                value={day.value}
                key={`day-${day.value}-${attempt}`}
                defaultChecked={shown.workDays.includes(day.value)}
                className="size-5 shrink-0 accent-primary outline-none"
              />
              {day.label}
            </label>
          ))}
        </div>
        {state.fieldErrors.workDays && (
          <p id="workDays-error" className="text-sm text-destructive">
            {state.fieldErrors.workDays}
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <FormField
          id="startTime"
          label="Abre"
          hint="Como 09:00."
          error={state.fieldErrors.startTime}
        >
          {(control) => (
            <Input
              {...control}
              name="startTime"
              autoComplete="off"
              maxLength={5}
              key={`startTime-${attempt}`}
              defaultValue={shown.startTime}
              required
            />
          )}
        </FormField>
        <FormField
          id="endTime"
          label="Cierra"
          hint="Como 18:00; 24:00 es medianoche."
          error={state.fieldErrors.endTime}
        >
          {(control) => (
            <Input
              {...control}
              name="endTime"
              autoComplete="off"
              maxLength={5}
              key={`endTime-${attempt}`}
              defaultValue={shown.endTime}
              required
            />
          )}
        </FormField>
        <FormField
          id="timeZone"
          label="Zona horaria"
          error={state.fieldErrors.timeZone}
        >
          {(control) => (
            <Input
              {...control}
              name="timeZone"
              autoComplete="off"
              maxLength={64}
              key={`timeZone-${attempt}`}
              defaultValue={shown.timeZone}
              required
            />
          )}
        </FormField>
      </div>

      <FormField
        id="holidays"
        label="Días festivos (opcional)"
        hint={holidayHint}
        error={state.fieldErrors.holidays}
      >
        {(control) => (
          <textarea
            {...control}
            name="holidays"
            rows={3}
            key={`holidays-${attempt}`}
            defaultValue={shown.holidays}
            className={textAreaClass}
          />
        )}
      </FormField>

      <div className="space-y-2">
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="contractual"
            value="1"
            key={`contractual-${attempt}`}
            defaultChecked={shown.contractual}
            className="size-5 shrink-0 accent-primary"
          />
          Es contractual (ya se comprometió con clientes)
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="makeDefault"
            value="1"
            key={`makeDefault-${attempt}`}
            defaultChecked={shown.makeDefault}
            className="size-5 shrink-0 accent-primary"
          />
          Usarla por omisión (empresas sin contrato)
        </label>
      </div>

      <StepUpFields
        idPrefix="plantilla"
        state={state}
        key={`plantilla-${attempt}`}
      />
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {pending ? "Guardando…" : submitLabel}
      </Button>
    </form>
  );
}
