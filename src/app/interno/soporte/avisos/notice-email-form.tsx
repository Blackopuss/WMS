"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";

import { setNoticeEmailAction, type NoticeEmailState } from "./actions";

export function NoticeEmailForm({ enabled }: { enabled: boolean }) {
  const [state, formAction, pending] = useActionState(
    async (): Promise<NoticeEmailState> => setNoticeEmailAction(!enabled),
    {},
  );
  return (
    <form action={formAction} className="space-y-3">
      <p className="text-sm">
        {enabled
          ? "Los avisos por correo están encendidos."
          : "Los avisos por correo están apagados."}
      </p>
      <Button
        type="submit"
        variant={enabled ? "outline" : "default"}
        disabled={pending}
      >
        {enabled ? "Apagar avisos por correo" : "Encender avisos por correo"}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.done && (
        <p role="status" className="text-sm text-muted-foreground">
          {state.done}
        </p>
      )}
    </form>
  );
}
