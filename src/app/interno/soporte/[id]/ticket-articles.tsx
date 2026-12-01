"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";

import type { TicketArticleState } from "../actions";

export function TicketArticleButton({
  label,
  action,
  variant = "outline",
}: {
  label: string;
  action: (prev: TicketArticleState) => Promise<TicketArticleState>;
  variant?: "outline" | "default";
}) {
  const [state, formAction, pending] = useActionState(action, {
    answers: 0,
  } satisfies TicketArticleState);
  return (
    <form action={formAction} className="flex flex-col gap-1 sm:items-end">
      <Button type="submit" variant={variant} disabled={pending}>
        {label}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
