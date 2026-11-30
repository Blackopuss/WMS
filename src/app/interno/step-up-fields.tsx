"use client";

import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { Input } from "@/components/ui/input";

/** What a critical console form answers when the confirmation fails. */
export type StepUpState = {
  stepUpError?: string;
  stepUpField?: "password" | "code";
};

/**
 * Password and two-step code of a critical console operation (ADR 0096).
 * The server checks them in the same submission; nothing is remembered,
 * so each operation asks again (a code works once).
 */
export function StepUpFields({
  idPrefix,
  state,
}: {
  idPrefix: string;
  state: StepUpState;
}) {
  const generic =
    state.stepUpError && !state.stepUpField ? state.stepUpError : undefined;
  return (
    <fieldset className="space-y-3 rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium">Confirma que eres tú</legend>
      {generic && (
        <p role="alert" className="text-sm text-destructive">
          {generic}
        </p>
      )}
      <FormField
        id={`${idPrefix}-password`}
        label="Tu contraseña"
        error={state.stepUpField === "password" ? state.stepUpError : undefined}
      >
        {(control) => (
          <PasswordInput
            {...control}
            name="password"
            autoComplete="current-password"
            required
          />
        )}
      </FormField>
      <FormField
        id={`${idPrefix}-code`}
        label="Código de tu app de dos pasos"
        hint="También sirve uno de tus códigos de recuperación."
        error={state.stepUpField === "code" ? state.stepUpError : undefined}
      >
        {(control) => (
          <Input
            {...control}
            name="code"
            autoComplete="one-time-code"
            inputMode="text"
            required
            className="max-w-xs"
          />
        )}
      </FormField>
    </fieldset>
  );
}
