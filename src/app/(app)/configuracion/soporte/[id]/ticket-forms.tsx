"use client";

import { useActionState, useRef } from "react";

import { useFocusFirstError } from "@/components/focus-first-error";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";

import {
  closeSupportTicketAction,
  reopenSupportTicketAction,
  replySupportTicketAction,
  type ReplyFormState,
  type TicketStepState,
} from "../actions";
import {
  ATTACHMENTS_HINT,
  fileInputClass,
  textAreaClass,
} from "../nuevo/new-ticket-form";

export function ReplyForm({ ticketId }: { ticketId: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(
    replySupportTicketAction.bind(null, ticketId),
    { body: "", answers: 0 } satisfies ReplyFormState,
  );
  useFocusFirstError(formRef, state);
  const errors = state.fieldErrors ?? {};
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
        Responder
      </h2>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.sent && (
        <p role="status" className="text-sm text-success">
          Se envió tu respuesta.
        </p>
      )}
      <FormField id="body" label="Tu mensaje" error={errors.body}>
        {(control) => (
          <textarea
            {...control}
            name="body"
            defaultValue={state.body}
            rows={4}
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
        {pending ? "Enviando…" : "Enviar respuesta"}
      </Button>
    </form>
  );
}

export function TicketStepButton({
  ticketId,
  step,
}: {
  ticketId: string;
  step: "close" | "reopen";
}) {
  const [state, formAction, pending] = useActionState(
    (step === "close"
      ? closeSupportTicketAction
      : reopenSupportTicketAction
    ).bind(null, ticketId),
    { answers: 0 } satisfies TicketStepState,
  );
  return (
    <form action={formAction} className="space-y-2">
      <Button
        type="submit"
        variant="outline"
        disabled={pending}
        className="w-full sm:w-auto"
      >
        {step === "close" ? "Cerrar ticket" : "Reabrir ticket"}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
