import type { NotificationType } from "@/platform/notifications";

export const SUPPORT_ANSWER_NOTICE: NotificationType = {
  key: "support.ticket_answered",
  module: null,
  label: "Respuestas de soporte",
  description:
    "Cuando el equipo de soporte contesta un ticket de tu empresa o lo deja esperando tu respuesta, resuelto o cerrado.",
  defaultEnabled: true,
  visibleWith: ["platform.support_ticket.read"],
};

export const SUPPORT_NOTIFICATION_TYPES: readonly NotificationType[] = [
  SUPPORT_ANSWER_NOTICE,
];
