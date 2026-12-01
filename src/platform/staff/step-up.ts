import "server-only";
import { log } from "@/lib";
import { recordPlatformEventSafely } from "@/platform/audit";
import { confirmIdentity, type StepUpResult } from "@/platform/auth";
import { sendEmail, staffStepUpLockedEmail } from "@/platform/email";
import { db } from "@/server";
import { getStaffMember, recordDenial } from "./members";
import {
  isCriticalStaffPermission,
  staffRoleCan,
  type StaffPermission,
} from "./permissions";
import { requestTrace } from "./trace";
const NOT_ALLOWED = "No tienes permiso para hacer esto.";
export async function confirmStaffAction(
  userId: string,
  permission: StaffPermission,
  input: {
    password: string;
    code: string;
  },
  headers: Headers,
  about: {
    organizationId?: string | null;
  } = {},
): Promise<StepUpResult> {
  if (!isCriticalStaffPermission(permission)) {
    throw new Error(`${permission} is not a critical console permission`);
  }
  const member = await getStaffMember(userId);
  const trace = await requestTrace();
  if (!member || !staffRoleCan(member.role, permission)) {
    await recordDenial({
      userId,
      role: member?.role ?? null,
      action: "console.permission_denied",
      permission,
      organizationId: about.organizationId ?? null,
    });
    return { ok: false, error: NOT_ALLOWED };
  }
  const result = await confirmIdentity(
    userId,
    { password: String(input.password ?? ""), code: String(input.code ?? "") },
    headers,
  );
  if (result.ok) return result;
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
  if (locked) await warnOperations(userId, member.role);
  return result;
}
const LOCK_NOTICE_MS = 15 * 60 * 1000;
async function warnOperations(userId: string, role: string): Promise<void> {
  const recent = await db.platformAuditEvent.findFirst({
    where: {
      actorUserId: userId,
      action: "console.step_up_locked",
      createdAt: { gt: new Date(Date.now() - LOCK_NOTICE_MS) },
    },
    select: { id: true },
  });
  if (recent) return;
  const trace = await requestTrace();
  await recordPlatformEventSafely({
    actorUserId: userId,
    actorRole: role,
    action: "console.step_up_locked",
    outcome: "FAILED",
    correlationId: trace.correlationId,
    ipAddress: trace.ip,
  });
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
