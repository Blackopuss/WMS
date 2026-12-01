"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { requireStaff } from "@/platform/staff";
import {
  SUPPORT_TICKET_PRIORITIES,
  saveSlaTemplateWithConfirmation,
  type SlaMinutesField,
} from "@/platform/support";

import type { StepUpState } from "../../step-up-fields";

export type TemplateFormValues = {
  name: string;
  minutes: Partial<Record<SlaMinutesField, string>>;
  workDays: string[];
  startTime: string;
  endTime: string;
  timeZone: string;
  holidays: string;
  contractual: boolean;
  makeDefault: boolean;
};

export type TemplateFormState = StepUpState & {
  fieldErrors: Partial<Record<string, string>>;
  formError?: string;
  saved?: boolean;
  values?: TemplateFormValues;
};

function valuesOf(formData: FormData): TemplateFormValues {
  const minutes: Partial<Record<SlaMinutesField, string>> = {};
  for (const priority of SUPPORT_TICKET_PRIORITIES) {
    const key = priority.toLowerCase() as Lowercase<typeof priority>;
    for (const kind of ["First", "Resolution"] as const) {
      const field = `${key}${kind}` as SlaMinutesField;
      minutes[field] = String(formData.get(field) ?? "");
    }
  }
  return {
    name: String(formData.get("name") ?? ""),
    minutes,
    workDays: formData.getAll("workDays").map(String),
    startTime: String(formData.get("startTime") ?? ""),
    endTime: String(formData.get("endTime") ?? ""),
    timeZone: String(formData.get("timeZone") ?? ""),
    holidays: String(formData.get("holidays") ?? ""),
    contractual: formData.get("contractual") === "1",
    makeDefault: formData.get("makeDefault") === "1",
  };
}

export async function saveTemplateAction(
  templateId: string | null,
  _prev: TemplateFormState,
  formData: FormData,
): Promise<TemplateFormState> {
  const staff = await requireStaff("console.sla.manage");
  const values = valuesOf(formData);
  const result = await saveSlaTemplateWithConfirmation(
    staff.userId,
    templateId,
    values,
    {
      password: String(formData.get("password") ?? ""),
      code: String(formData.get("code") ?? ""),
    },
    await headers(),
  );
  if (!result.ok) {
    if ("stepUpError" in result) {
      return {
        fieldErrors: {},
        stepUpError: result.stepUpError,
        stepUpField: result.stepUpField,
        values,
      };
    }
    return {
      fieldErrors: result.fieldErrors ?? {},
      formError: result.formError,
      values,
    };
  }
  revalidatePath("/interno/soporte/sla");
  if (!templateId) redirect(`/interno/soporte/sla/${result.templateId}`);
  revalidatePath(`/interno/soporte/sla/${result.templateId}`);
  return { fieldErrors: {}, saved: true };
}
