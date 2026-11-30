import "server-only";

import { log } from "@/lib";
import { recordPlatformEventSafely } from "@/platform/audit";
import { confirmIdentity, type StepUpResult } from "@/platform/auth";
import { sendEmail, staffStepUpLockedEmail } from "@/platform/email";

import { getStaffMember } from "./members";
import {
  isCriticalStaffPermission,
  staffRoleCan,
  type StaffPermission,
} from "./permissions";
import { requestTrace } from "./trace";

const NOT_ALLOWED = "No tienes permiso para hacer esto.";

/**
 * Re-authentication before a critical console operation (ADR 0096): the
 * password and a two-step code in the same submission, through
 * `confirmIdentity` (attempt limit reserved before verifying, an app code
 * works once, a backup code is spent). It lasts this one submission: no
 * "recently confirmed" window is kept.
 *
 * The role is read again here, so a person without the permission never
 * gets as far as typing a code that would be spent for nothing. A failure
 * is logged as FAILED (which field, never what was typed); reaching the
 * attempt limit also warns operations by email.
 */
export async function confirmStaffAction(
  userId: string,
  permission: StaffPermission,
  input: { password: string; code: string },
  headers: Headers,
  about: { organizationId?: string | null } = {},
): Promise<StepUpResult> {
  if (!isCriticalStaffPermission(permission)) {
    throw new Error(`${permission} is not a critical console permission`);
  }
  const member = await getStaffMember(userId);
  const trace = await requestTrace();
  if (!member || !staffRoleCan(member.role, permission)) {
    await recordPlatformEventSafely({
      actorUserId: userId,
      actorRole: member?.role ?? null,
      action: "console.permission_denied",
      outcome: "DENIED",
      organizationId: about.organizationId ?? null,
      correlationId: trace.correlationId,
      ipAddress: trace.ip,
      metadata: { permiso: permission },
    });
    return { ok: false, error: NOT_ALLOWED };
  }

  const result = await confirmIdentity(
    userId,
    { password: String(input.password ?? ""), code: String(input.code ?? "") },
    headers,
  );
  if (result.ok) return result;

  // Without a field the attempt limit stopped it (PLT-06).
  const locked = !result.field;
  await recordPlatformEventSafely({
    actorUserId: userId,
    actorRole: member.role,
    action: "console.step_up_failed",
    outcome: "FAILED",
    organizationId: about.organizationId ?? null,
    correlationId: trace.correlationId,
    ipAddress: trace.ip,
    metadata: { permiso: permission, campo: result.field ?? "limite" },
  });
  if (locked) await warnOperations(userId);
  return result;
}

async function warnOperations(userId: string): Promise<void> {
  const to = process.env.ALERT_EMAIL?.trim();
  if (!to) return;
  try {
    await sendEmail(
      staffStepUpLockedEmail({
        to,
        server: new URL(process.env.BETTER_AUTH_URL ?? "http://localhost").host,
        staffUserId: userId,
      }),
    );
  } catch (error) {
    log.error("staff_step_up_alert_failed", error);
  }
}
