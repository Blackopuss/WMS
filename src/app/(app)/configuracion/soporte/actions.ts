"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ForbiddenError } from "@/lib";
import {
  closeSupportTicket,
  createSupportTicket,
  reopenSupportTicket,
  replyToSupportTicket,
  type TicketField,
  type TicketResult,
  type UploadedImage,
} from "@/platform/support";
import { requireOrganizationContext } from "@/platform/tenancy";

export type TicketFormState = {
  error?: string;
  fieldErrors?: Partial<Record<TicketField, string>>;
  values: { subject: string; category: string; priority: string; body: string };
  answers: number;
};

export type ReplyFormState = {
  error?: string;
  fieldErrors?: Partial<Record<TicketField, string>>;
  body: string;
  answers: number;
  sent?: boolean;
};

export type TicketStepState = { error?: string; answers: number };

const ID = /^[0-9a-f-]{36}$/i;

async function imagesOf(formData: FormData): Promise<UploadedImage[]> {
  const files = formData
    .getAll("attachments")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0)
    .slice(0, 4);
  return Promise.all(
    files.map(async (file) => ({
      name: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
    })),
  );
}

async function guarded(
  run: () => Promise<TicketResult>,
): Promise<TicketResult> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return { ok: false, formError: error.message };
    }
    throw error;
  }
}

export async function createSupportTicketAction(
  prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const { user, organization } = await requireOrganizationContext();
  const values = {
    subject: String(formData.get("subject") ?? "").slice(0, 200),
    category: String(formData.get("category") ?? ""),
    priority: String(formData.get("priority") ?? ""),
    body: String(formData.get("body") ?? "").slice(0, 6000),
  };
  const attachments = await imagesOf(formData);
  const result = await guarded(() =>
    createSupportTicket(
      { organizationId: organization.id, userId: user.id },
      values,
      attachments,
    ),
  );
  if (!result.ok) {
    return {
      error: result.formError,
      fieldErrors: result.fieldErrors,
      values,
      answers: prev.answers + 1,
    };
  }
  revalidatePath("/configuracion/soporte");
  redirect(`/configuracion/soporte/${result.ticketId}`);
}

export async function replySupportTicketAction(
  ticketId: string,
  prev: ReplyFormState,
  formData: FormData,
): Promise<ReplyFormState> {
  const { user, organization } = await requireOrganizationContext();
  const body = String(formData.get("body") ?? "").slice(0, 6000);
  if (!ID.test(ticketId)) {
    return { error: "Este ticket no existe.", body, answers: prev.answers + 1 };
  }
  const attachments = await imagesOf(formData);
  const result = await guarded(() =>
    replyToSupportTicket(
      { organizationId: organization.id, userId: user.id },
      ticketId,
      { body },
      attachments,
    ),
  );
  if (!result.ok) {
    return {
      error: result.formError,
      fieldErrors: result.fieldErrors,
      body,
      answers: prev.answers + 1,
    };
  }
  revalidatePath(`/configuracion/soporte/${ticketId}`);
  revalidatePath("/configuracion/soporte");
  return { body: "", answers: prev.answers + 1, sent: true };
}

export async function closeSupportTicketAction(
  ticketId: string,
  prev: TicketStepState,
): Promise<TicketStepState> {
  return ticketStep(ticketId, prev, closeSupportTicket);
}

export async function reopenSupportTicketAction(
  ticketId: string,
  prev: TicketStepState,
): Promise<TicketStepState> {
  return ticketStep(ticketId, prev, reopenSupportTicket);
}

async function ticketStep(
  ticketId: string,
  prev: TicketStepState,
  step: typeof closeSupportTicket,
): Promise<TicketStepState> {
  const { user, organization } = await requireOrganizationContext();
  if (!ID.test(ticketId)) {
    return { error: "Este ticket no existe.", answers: prev.answers + 1 };
  }
  const result = await guarded(() =>
    step({ organizationId: organization.id, userId: user.id }, ticketId),
  );
  if (!result.ok) {
    return {
      error: result.formError ?? "No se pudo cambiar el ticket.",
      answers: prev.answers + 1,
    };
  }
  revalidatePath(`/configuracion/soporte/${ticketId}`);
  revalidatePath("/configuracion/soporte");
  return { answers: prev.answers + 1 };
}
