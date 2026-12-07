"use client";

import { Loader2 } from "lucide-react";
import { useActionState, useRef } from "react";

import { FormField } from "@/components/form-field";
import { useFocusFirstError } from "@/components/focus-first-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

import {
  saveReworkOrderAction,
  type ReworkFormState,
  type ReworkFormValues,
} from "./actions";

const areaClass =
  "min-h-24 w-full rounded-lg border border-input bg-transparent px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm";

export function ReworkOrderForm({
  orderId,
  unitName,
  bySerial,
  areas,
  people,
  initial,
  submitLabel,
}: {
  orderId?: string;
  unitName: string;
  bySerial: boolean;
  areas: { id: string; path: string }[];
  people: { id: string; name: string }[];
  initial: ReworkFormValues;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(
    saveReworkOrderAction.bind(null, { orderId }),
    { values: initial, answers: 0 } satisfies ReworkFormState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, state);
  const errors = state.fieldErrors ?? {};
  const key = (name: string) => `${name}-${state.answers}`;
  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      className="max-w-xl space-y-4"
    >
      {(state.error || errors.source) && (
        <p role="alert" className="text-sm text-destructive">
          {state.error ?? errors.source}
        </p>
      )}
      <input type="hidden" name="source" value={state.values.source} />
      <FormField
        id="quantity"
        label={`Cuánto se restaura (${unitName})`}
        error={errors.quantity}
      >
        {(control) => (
          <Input
            {...control}
            name="quantity"
            inputMode="decimal"
            autoComplete="off"
            maxLength={20}
            defaultValue={state.values.quantity}
            key={key("quantity")}
          />
        )}
      </FormField>
      {bySerial && (
        <FormField
          id="serials"
          label="Series que se restauran (una por renglón)"
          error={errors.serials}
        >
          {(control) => (
            <textarea
              {...control}
              name="serials"
              className={areaClass}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              defaultValue={state.values.serials}
              key={key("serials")}
            />
          )}
        </FormField>
      )}
      <FormField
        id="parts"
        label="Repuestos (opcional)"
        hint="Uno por renglón: clave y cantidad para toda la orden, por ejemplo «TOR-01 4»."
        error={errors.parts}
      >
        {(control) => (
          <textarea
            {...control}
            name="parts"
            className={areaClass}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={state.values.parts}
            key={key("parts")}
          />
        )}
      </FormField>
      {areas.length === 0 ? (
        <p className="text-sm">
          <span className="font-medium">Área de producción:</span> «Producción»,
          que se agrega al almacén al crear la orden.
        </p>
      ) : (
        <FormField
          id="areaLocationId"
          label="Área de producción"
          error={errors.areaLocationId}
        >
          {(control) => (
            <NativeSelect
              {...control}
              name="areaLocationId"
              defaultValue={state.values.areaLocationId}
              key={key("areaLocationId")}
            >
              <option key="none" value="">
                Elige un área
              </option>
              {areas.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.path}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      )}
      <FormField id="dueOn" label="Para cuándo (opcional)" error={errors.dueOn}>
        {(control) => (
          <Input
            {...control}
            name="dueOn"
            type="date"
            defaultValue={state.values.dueOn}
            key={key("dueOn")}
          />
        )}
      </FormField>
      <FormField id="priority" label="Prioridad" error={errors.priority}>
        {(control) => (
          <NativeSelect
            {...control}
            name="priority"
            defaultValue={state.values.priority}
            key={key("priority")}
          >
            <option key="NORMAL" value="NORMAL">
              Normal
            </option>
            <option key="URGENT" value="URGENT">
              Urgente
            </option>
          </NativeSelect>
        )}
      </FormField>
      {people.length > 0 && (
        <fieldset
          className="space-y-2"
          aria-describedby={errors.assigneeIds ? "assignees-error" : undefined}
        >
          <legend className="text-sm font-medium">
            Quién la hace (opcional)
          </legend>
          <div key={key("assignees")} className="grid gap-1 sm:grid-cols-2">
            {people.map((person) => (
              <label
                key={person.id}
                className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-muted"
              >
                <input
                  type="checkbox"
                  name="assigneeIds"
                  value={person.id}
                  defaultChecked={state.values.assigneeIds.includes(person.id)}
                  className="size-5 accent-primary"
                />
                {person.name}
              </label>
            ))}
          </div>
          {errors.assigneeIds && (
            <p
              id="assignees-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {errors.assigneeIds}
            </p>
          )}
        </fieldset>
      )}
      <FormField id="note" label="Indicaciones (opcional)" error={errors.note}>
        {(control) => (
          <Input
            {...control}
            name="note"
            maxLength={500}
            autoComplete="off"
            defaultValue={state.values.note}
            key={key("note")}
          />
        )}
      </FormField>
      <Button type="submit" size="lg" className="min-h-12" disabled={pending}>
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {submitLabel}
      </Button>
    </form>
  );
}
