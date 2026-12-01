"use server";

import { revalidatePath } from "next/cache";

import { requireStaff } from "@/platform/staff";
import { setStaffNoticeEmail } from "@/platform/support";

export type NoticeEmailState = { error?: string; done?: string };

export async function setNoticeEmailAction(
  enabled: boolean,
): Promise<NoticeEmailState> {
  const staff = await requireStaff("console.ticket.read");
  const result = await setStaffNoticeEmail(staff.userId, enabled === true);
  if (!result.ok) return { error: result.formError };
  revalidatePath("/interno/soporte/avisos");
  return {
    done: enabled
      ? "Listo: recibirás los avisos de soporte por correo."
      : "Listo: ya no recibirás avisos de soporte por correo.",
  };
}
