"use client";

import { useActionState, useRef } from "react";

import { useFocusFirstError } from "@/components/focus-first-error";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

import { textAreaClass } from "../../../(app)/configuracion/soporte/nuevo/new-ticket-form";
import {
  staffReplyTicketAction,
  staffTicketAssignAction,
  staffTicketPriorityAction,
  staffTicketStatusAction,
  staffTicketTimeAction,
  type StaffTicketFormState,
} from "../actions";

type Option = { value: string; label: string };

function Messages({ state }: { state: StaffTicketFormState }) {
  return (
    <>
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
    </>
  );
}

export function StaffReplyForm({ ticketId }: { ticketId: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(
    staffReplyTicketAction.bind(null, ticketId),
    { answers: 0 } satisfies StaffTicketFormState,
  );
  useFocusFirstError(formRef, state);
  return (
    <form
      ref={formRef}
      key={state.answers}
      action={formAction}
      noValidate
      aria-labelledby="responder"
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
    >
      <h2 id="responder" className="font-medium">
        Responder o dejar una nota
      </h2>
      <Messages state={state} />
      <FormField id="body" label="Mensaje" error={state.fieldErrors?.body}>
        {(control) => (
          <textarea
            {...control}
            name="body"
            defaultValue={state.values?.body ?? ""}
            rows={5}
            maxLength={5000}
            className={textAreaClass}
          />
        )}
      </FormField>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="internal"
          value="1"
          defaultChecked={state.values?.internal === "1"}
          className="size-4 accent-primary"
        />
        Nota interna: solo la ve el personal
      </label>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        Guardar mensaje
      </Button>
    </form>
  );
}

function SelectForm({
  id,
  label,
  name,
  options,
  current,
  submit,
  action,
}: {
  id: string;
  label: string;
  name: "status" | "priority" | "assignee";
  options: Option[];
  current: string;
  submit: string;
  action: (
    prev: StaffTicketFormState,
    formData: FormData,
  ) => Promise<StaffTicketFormState>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(action, {
    answers: 0,
  } satisfies StaffTicketFormState);
  useFocusFirstError(formRef, state);
  return (
    <form
      ref={formRef}
      key={state.answers}
      action={formAction}
      noValidate
      className="space-y-3"
    >
      <Messages state={state} />
      <FormField id={id} label={label} error={state.fieldErrors?.[name]}>
        {(control) => (
          <NativeSelect
            {...control}
            name={name}
            defaultValue={state.values?.[name] ?? current}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <Button
        type="submit"
        variant="outline"
        disabled={pending}
        className="w-full sm:w-auto"
      >
        {submit}
      </Button>
    </form>
  );
}

export function StaffStatusForm({
  ticketId,
  options,
  current,
}: {
  ticketId: string;
  options: Option[];
  current: string;
}) {
  return (
    <SelectForm
      id="status"
      label="Estado"
      name="status"
      options={options}
      current={current}
      submit="Cambiar estado"
      action={staffTicketStatusAction.bind(null, ticketId)}
    />
  );
}

export function StaffPriorityForm({
  ticketId,
  options,
  current,
}: {
  ticketId: string;
  options: Option[];
  current: string;
}) {
  return (
    <SelectForm
      id="priority"
      label="Prioridad"
      name="priority"
      options={options}
      current={current}
      submit="Cambiar prioridad"
      action={staffTicketPriorityAction.bind(null, ticketId)}
    />
  );
}

export function StaffAssignForm({
  ticketId,
  options,
  current,
}: {
  ticketId: string;
  options: Option[];
  current: string;
}) {
  return (
    <SelectForm
      id="assignee"
      label="Asignado a"
      name="assignee"
      options={options}
      current={current}
      submit="Cambiar asignación"
      action={staffTicketAssignAction.bind(null, ticketId)}
    />
  );
}

export function StaffTimeForm({ ticketId }: { ticketId: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(
    staffTicketTimeAction.bind(null, ticketId),
    { answers: 0 } satisfies StaffTicketFormState,
  );
  useFocusFirstError(formRef, state);
  return (
    <form
      ref={formRef}
      key={state.answers}
      action={formAction}
      noValidate
      className="space-y-3"
    >
      <Messages state={state} />
      <FormField
        id="minutes"
        label="Minutos"
        error={state.fieldErrors?.minutes}
      >
        {(control) => (
          <Input
            {...control}
            name="minutes"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={state.values?.minutes ?? ""}
            maxLength={4}
          />
        )}
      </FormField>
      <FormField
        id="note"
        label="Nota (opcional)"
        error={state.fieldErrors?.note}
      >
        {(control) => (
          <Input
            {...control}
            name="note"
            autoComplete="off"
            defaultValue={state.values?.note ?? ""}
            maxLength={200}
          />
        )}
      </FormField>
      <Button
        type="submit"
        variant="outline"
        disabled={pending}
        className="w-full sm:w-auto"
      >
        Registrar tiempo
      </Button>
    </form>
  );
}
