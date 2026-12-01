"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";

import type { ArticleStatusState } from "./actions";

export function ArticleStatusButton({
  label,
  action,
}: {
  label: string;
  action: (prev: ArticleStatusState) => Promise<ArticleStatusState>;
}) {
  const [state, formAction, pending] = useActionState(action, {
    answers: 0,
  } satisfies ArticleStatusState);
  return (
    <form action={formAction} className="space-y-2">
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" variant="outline" disabled={pending}>
        {label}
      </Button>
    </form>
  );
}
