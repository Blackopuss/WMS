"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { DEMO_DATASET_KEYS, moduleRegistry } from "@/modules/registry";
import {
  createDemoCompanyWithConfirmation,
  previewDemoAccount,
  requirePlatformStaff,
  type DemoField,
} from "@/platform/billing";

import type { StepUpState } from "../step-up-fields";

export type DemoState = StepUpState & {
  fieldErrors: Partial<Record<DemoField, string>>;
  formError?: string;
  values?: { email: string; name: string };
  confirm?: { name: string; email: string };
};

export async function createDemoAction(
  _prev: DemoState,
  formData: FormData,
): Promise<DemoState> {
  const staff = await requirePlatformStaff("console.demo.create");
  const values = {
    email: String(formData.get("email") ?? ""),
    name: String(formData.get("name") ?? ""),
  };
  const typed = values.email.trim().toLowerCase();
  const confirmedEmail = String(formData.get("confirmedEmail") ?? "");
  if (formData.get("confirm") !== "1" || confirmedEmail !== typed) {
    const preview = await previewDemoAccount(staff.userId, {
      email: values.email,
    });
    if (!preview.ok) return { fieldErrors: preview.fieldErrors, values };
    return {
      fieldErrors: {},
      values,
      confirm: { name: preview.name, email: preview.email },
    };
  }
  const result = await createDemoCompanyWithConfirmation(
    moduleRegistry,
    staff.userId,
    { ...values, dataset: String(formData.get("dataset") ?? "generic") },
    { datasets: DEMO_DATASET_KEYS },
    {
      password: String(formData.get("password") ?? ""),
      code: String(formData.get("code") ?? ""),
    },
    await headers(),
  );
  if (!result.ok) {
    if ("stepUpError" in result) {
      const account = await previewDemoAccount(staff.userId, {
        email: values.email,
      });
      return {
        fieldErrors: {},
        stepUpError: result.stepUpError,
        stepUpField: result.stepUpField,
        values,
        confirm: account.ok
          ? { name: account.name, email: account.email }
          : undefined,
      };
    }
    return {
      fieldErrors: result.fieldErrors,
      formError: result.formError,
      values,
    };
  }
  redirect(`/interno/demostraciones/${result.organizationId}`);
}
