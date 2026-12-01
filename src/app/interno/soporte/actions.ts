"use server";

import { revalidatePath } from "next/cache";

import {
  assignTicket,
  changeTicketPriority,
  changeTicketStatus,
  logTicketTime,
  replyAsStaff,
  type StaffTicketResult,
  type TicketField,
} from "@/platform/support";
import {
  linkArticleToTicket,
  unlinkArticleFromTicket,
} from "@/platform/knowledge";
import { requireStaff } from "@/platform/staff";

export type StaffTicketFormState = {
  error?: string;
  fieldErrors?: Partial<Record<TicketField, string>>;
  values?: Record<string, string>;
  done?: string;
  answers: number;
};

const ID = /^[0-9a-f-]{36}$/i;

function answer(
  ticketId: string,
  prev: StaffTicketFormState,
  result: StaffTicketResult,
  values: Record<string, string>,
  done: string,
): StaffTicketFormState {
  if (!result.ok) {
    return {
      error: result.formError,
      fieldErrors: result.fieldErrors,
      values,
      answers: prev.answers + 1,
    };
  }
  revalidatePath(`/interno/soporte/${ticketId}`);
  revalidatePath("/interno/soporte");
  return { done, answers: prev.answers + 1 };
}

function missing(prev: StaffTicketFormState): StaffTicketFormState {
  return { error: "Este ticket no existe.", answers: prev.answers + 1 };
}

export async function staffReplyTicketAction(
  ticketId: string,
  prev: StaffTicketFormState,
  formData: FormData,
): Promise<StaffTicketFormState> {
  const staff = await requireStaff("console.ticket.manage");
  if (!ID.test(ticketId)) return missing(prev);
  const values = {
    body: String(formData.get("body") ?? "").slice(0, 6000),
    internal: formData.get("internal") === "1" ? "1" : "",
  };
  const internal = values.internal === "1";
  const result = await replyAsStaff(staff.userId, ticketId, {
    body: values.body,
    internal,
  });
  return answer(
    ticketId,
    prev,
    result,
    values,
    internal
      ? "Se guardó la nota interna."
      : "Se envió la respuesta a la empresa.",
  );
}

export async function staffTicketStatusAction(
  ticketId: string,
  prev: StaffTicketFormState,
  formData: FormData,
): Promise<StaffTicketFormState> {
  const staff = await requireStaff("console.ticket.manage");
  if (!ID.test(ticketId)) return missing(prev);
  const status = String(formData.get("status") ?? "");
  const result = await changeTicketStatus(staff.userId, ticketId, status);
  return answer(ticketId, prev, result, { status }, "Se cambió el estado.");
}

export async function staffTicketPriorityAction(
  ticketId: string,
  prev: StaffTicketFormState,
  formData: FormData,
): Promise<StaffTicketFormState> {
  const staff = await requireStaff("console.ticket.manage");
  if (!ID.test(ticketId)) return missing(prev);
  const priority = String(formData.get("priority") ?? "");
  const result = await changeTicketPriority(staff.userId, ticketId, priority);
  return answer(
    ticketId,
    prev,
    result,
    { priority },
    "Se cambió la prioridad.",
  );
}

export async function staffTicketAssignAction(
  ticketId: string,
  prev: StaffTicketFormState,
  formData: FormData,
): Promise<StaffTicketFormState> {
  const staff = await requireStaff("console.ticket.manage");
  if (!ID.test(ticketId)) return missing(prev);
  const assignee = String(formData.get("assignee") ?? "");
  const result = await assignTicket(staff.userId, ticketId, assignee);
  return answer(
    ticketId,
    prev,
    result,
    { assignee },
    "Se cambió la asignación.",
  );
}

export async function staffTicketTimeAction(
  ticketId: string,
  prev: StaffTicketFormState,
  formData: FormData,
): Promise<StaffTicketFormState> {
  const staff = await requireStaff("console.ticket.manage");
  if (!ID.test(ticketId)) return missing(prev);
  const values = {
    minutes: String(formData.get("minutes") ?? "").slice(0, 10),
    note: String(formData.get("note") ?? "").slice(0, 300),
  };
  const result = await logTicketTime(staff.userId, ticketId, values);
  return answer(ticketId, prev, result, values, "Se registró el tiempo.");
}

export type TicketArticleState = { error?: string; answers: number };

export async function linkTicketArticleAction(
  ticketId: string,
  articleId: string,
  prev: TicketArticleState,
): Promise<TicketArticleState> {
  const staff = await requireStaff("console.ticket.manage");
  if (!ID.test(ticketId) || !ID.test(articleId)) {
    return { error: "Este ticket no existe.", answers: prev.answers + 1 };
  }
  const result = await linkArticleToTicket(staff.userId, ticketId, articleId);
  if (!result.ok) return { error: result.formError, answers: prev.answers + 1 };
  revalidatePath(`/interno/soporte/${ticketId}`);
  return { answers: prev.answers + 1 };
}

export async function unlinkTicketArticleAction(
  ticketId: string,
  linkId: string,
  prev: TicketArticleState,
): Promise<TicketArticleState> {
  const staff = await requireStaff("console.ticket.manage");
  if (!ID.test(ticketId) || !ID.test(linkId)) {
    return { error: "Este ticket no existe.", answers: prev.answers + 1 };
  }
  const result = await unlinkArticleFromTicket(staff.userId, ticketId, linkId);
  if (!result.ok) return { error: result.formError, answers: prev.answers + 1 };
  revalidatePath(`/interno/soporte/${ticketId}`);
  return { answers: prev.answers + 1 };
}
