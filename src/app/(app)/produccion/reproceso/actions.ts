"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isAppError } from "@/lib";
import {
  createReworkOrder,
  updateReworkOrder,
  type ProductionOrderField,
  type ProductionOrderResult,
} from "@/modules/production";
import { requireOrganizationContext } from "@/platform/tenancy";

const text = (formData: FormData, name: string, max: number) =>
  String(formData.get(name) ?? "").slice(0, max);

const idOf = (value: unknown) => String(value ?? "").slice(0, 36);

export type ReworkFormValues = {
  source: string;
  quantity: string;
  serials: string;
  parts: string;
  areaLocationId: string;
  dueOn: string;
  priority: string;
  note: string;
  assigneeIds: string[];
};

export type ReworkFormState = {
  error?: string;
  fieldErrors?: Partial<Record<ProductionOrderField, string>>;
  values: ReworkFormValues;
  answers: number;
};

function readForm(formData: FormData): ReworkFormValues {
  return {
    source: text(formData, "source", 160),
    quantity: text(formData, "quantity", 30),
    serials: text(formData, "serials", 20000),
    parts: text(formData, "parts", 4000),
    areaLocationId: idOf(formData.get("areaLocationId")),
    dueOn: text(formData, "dueOn", 10),
    priority: text(formData, "priority", 10),
    note: text(formData, "note", 600),
    assigneeIds: formData
      .getAll("assigneeIds")
      .slice(0, 50)
      .map((value) => idOf(value)),
  };
}

export async function saveReworkOrderAction(
  target: { orderId?: string },
  previous: ReworkFormState,
  formData: FormData,
): Promise<ReworkFormState> {
  const { user, organization } = await requireOrganizationContext();
  const who = { organizationId: organization.id, userId: user.id };
  const values = readForm(formData);
  const answers = previous.answers + 1;
  let result: ProductionOrderResult;
  try {
    result = target.orderId
      ? await updateReworkOrder(who, idOf(target.orderId), values)
      : await createReworkOrder(who, values);
  } catch (error) {
    if (isAppError(error) && error.kind === "forbidden") {
      return { error: error.message, values, answers };
    }
    throw error;
  }
  if (!result.ok) {
    return {
      error: result.formError,
      fieldErrors: result.fieldErrors,
      values,
      answers,
    };
  }
  revalidatePath("/produccion");
  revalidatePath(`/produccion/${result.orderId}`);
  redirect(`/produccion/${result.orderId}`);
}
