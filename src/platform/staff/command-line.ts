import "server-only";

import { isAPIError } from "better-auth/api";
import { z } from "zod";

import { newId } from "@/lib";
import { recordPlatformEventSafely } from "@/platform/audit";
import {
  auth,
  normalizeBackupCode,
  normalizeTotpCode,
  refundAttempt,
  reserveAttempt,
  settleFailure,
  throttleKeys,
  tooManyAttemptsMessage,
} from "@/platform/auth";
import { db } from "@/server";

import { isStaffRole, type StaffRole } from "./permissions";

export const COMMAND_LINE_STAFF_ROLE: StaffRole = "ADMIN";
export const COMMAND_LINE_CONFIRMATION_MINUTES = 5;
export const COMMAND_LINE_USER_AGENT = "WARESYS línea de comandos";

export const COMMAND_LINE_MESSAGES = {
  denied:
    "No se pudo confirmar la identidad de una cuenta de personal con rol de administración.",
  wrongCode: "El código no es válido.",
  usedCode:
    "Ese código ya se usó. Espera a que tu app muestre uno nuevo e inténtalo otra vez.",
  cancelled: "Se canceló la confirmación. No se hizo ningún cambio.",
  unavailable: "No se pudo confirmar la identidad. Inténtalo de nuevo.",
  expired:
    "La confirmación de identidad venció o ya se usó. Vuelve a correr el comando.",
} as const;

export type CommandLineField = "password" | "code";

export type CommandLineAsk = (
  field: CommandLineField,
) => Promise<string | null>;

export type StaffConfirmation = {
  readonly userId: string;
  readonly role: StaffRole;
  readonly confirmedAt: Date;
  readonly operation: string;
};

export type CommandLineConfirmationResult =
  | { ok: true; confirmation: StaffConfirmation }
  | {
      ok: false;
      reason:
        | "cancelled"
        | "denied"
        | "wrong_code"
        | "used_code"
        | "throttled"
        | "unavailable";
      message: string;
    };

export class StaffConfirmationExpired extends Error {
  constructor() {
    super(COMMAND_LINE_MESSAGES.expired);
    this.name = "StaffConfirmationExpired";
  }
}

const sessionTokens = new WeakMap<StaffConfirmation, string>();

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const passwordSchema = z.string().min(1).max(1024);

function confirmationOf(input: {
  userId: string;
  role: StaffRole;
  operation: string;
  sessionToken: string;
}): StaffConfirmation {
  const confirmation = Object.freeze({
    userId: input.userId,
    role: input.role,
    confirmedAt: new Date(),
    operation: input.operation,
  });
  sessionTokens.set(confirmation, input.sessionToken);
  return confirmation;
}

function cookieHeaderOf(headers: Headers): string {
  return headers
    .getSetCookie()
    .filter((cookie) => !/;\s*max-age=0/i.test(cookie))
    .map((cookie) => cookie.split(";")[0]!)
    .join("; ");
}

async function adminAccountOf(email: string) {
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, emailVerified: true, twoFactorEnabled: true },
  });
  if (!user) return null;
  const staff = await db.platformStaff.findFirst({
    where: { userId: user.id, disabledAt: null },
    select: { role: true },
  });
  if (!staff || !isStaffRole(staff.role)) return null;
  return { ...user, role: staff.role };
}

async function noteFailure(
  userId: string,
  role: StaffRole,
  operation: string,
  field: string,
): Promise<void> {
  await recordPlatformEventSafely({
    actorUserId: userId,
    actorRole: role,
    action: "console.step_up_failed",
    outcome: "FAILED",
    correlationId: newId(),
    metadata: {
      operacion: operation,
      campo: field,
      origen: "línea de comandos",
    },
  });
}

const fail = (
  reason: Exclude<CommandLineConfirmationResult, { ok: true }>["reason"],
): CommandLineConfirmationResult => ({
  ok: false,
  reason,
  message:
    reason === "wrong_code"
      ? COMMAND_LINE_MESSAGES.wrongCode
      : reason === "used_code"
        ? COMMAND_LINE_MESSAGES.usedCode
        : reason === "cancelled"
          ? COMMAND_LINE_MESSAGES.cancelled
          : reason === "unavailable"
            ? COMMAND_LINE_MESSAGES.unavailable
            : COMMAND_LINE_MESSAGES.denied,
});

async function deleteSessionByToken(token: string): Promise<void> {
  await db.session.deleteMany({ where: { token } });
}

export async function confirmStaffAtCommandLine(input: {
  email: string;
  operation: string;
  ask: CommandLineAsk;
}): Promise<CommandLineConfirmationResult> {
  const password = await input.ask("password");
  if (password === null) return fail("cancelled");
  const rawCode = await input.ask("code");
  if (rawCode === null) return fail("cancelled");

  const email = emailSchema.safeParse(input.email);
  const typed = passwordSchema.safeParse(password);
  if (!email.success || !typed.success) return fail("denied");
  const totp = normalizeTotpCode(rawCode);
  const backup = totp ? null : normalizeBackupCode(rawCode);

  const account = await adminAccountOf(email.data);
  if (!account) return fail("denied");
  if (
    account.role !== COMMAND_LINE_STAFF_ROLE ||
    !account.emailVerified ||
    !account.twoFactorEnabled
  ) {
    await noteFailure(account.id, account.role, input.operation, "rol");
    return fail("denied");
  }

  const key = throttleKeys.stepUp(account.id);
  const wait = await reserveAttempt([key]);
  if (wait > 0) {
    return {
      ok: false,
      reason: "throttled",
      message: tooManyAttemptsMessage(wait),
    };
  }

  const requestHeaders = new Headers({ "user-agent": COMMAND_LINE_USER_AGENT });
  let challenge: Headers;
  try {
    const signedIn = await auth.api.signInEmail({
      body: { email: email.data, password: typed.data },
      headers: requestHeaders,
      returnHeaders: true,
    });
    const body = signedIn.response as {
      twoFactorRedirect?: boolean;
      token?: string | null;
    };
    if (!body.twoFactorRedirect) {
      if (body.token) await deleteSessionByToken(body.token);
      await refundAttempt([key]);
      return fail("denied");
    }
    challenge = new Headers({
      "user-agent": COMMAND_LINE_USER_AGENT,
      cookie: cookieHeaderOf(signedIn.headers),
    });
  } catch (error) {
    if (
      isAPIError(error) &&
      (error.status === "UNAUTHORIZED" || error.statusCode === 401)
    ) {
      await settleFailure([key]);
      await noteFailure(
        account.id,
        account.role,
        input.operation,
        "contraseña",
      );
      return fail("denied");
    }
    await refundAttempt([key]);
    if (isAPIError(error)) return fail("denied");
    throw error;
  }

  if (!totp && !backup) {
    await settleFailure([key]);
    await noteFailure(account.id, account.role, input.operation, "código");
    return fail("wrong_code");
  }

  let sessionToken: string;
  try {
    const verified = totp
      ? await auth.api.verifyTOTP({ body: { code: totp }, headers: challenge })
      : await auth.api.verifyBackupCode({
          body: { code: backup! },
          headers: challenge,
        });
    if (!verified.token || verified.user.id !== account.id) {
      if (verified.token) await deleteSessionByToken(verified.token);
      await refundAttempt([key]);
      return fail("unavailable");
    }
    sessionToken = verified.token;
  } catch (error) {
    const code = isAPIError(error) ? String(error.body?.code ?? "") : "";
    if (
      code === "INVALID_CODE" ||
      code === "INVALID_BACKUP_CODE" ||
      (isAPIError(error) && error.status === "CONFLICT")
    ) {
      await settleFailure([key]);
      await noteFailure(account.id, account.role, input.operation, "código");
      return fail("wrong_code");
    }
    await refundAttempt([key]);
    if (isAPIError(error)) return fail("unavailable");
    throw error;
  }

  if (
    totp &&
    (await reserveAttempt([throttleKeys.totpUsed(account.id, totp)])) > 0
  ) {
    await deleteSessionByToken(sessionToken);
    await settleFailure([key]);
    await noteFailure(
      account.id,
      account.role,
      input.operation,
      "código usado",
    );
    return fail("used_code");
  }

  await db.session.updateMany({
    where: { token: sessionToken, userId: account.id },
    data: {
      expiresAt: new Date(
        Date.now() + COMMAND_LINE_CONFIRMATION_MINUTES * 60_000,
      ),
      userAgent: COMMAND_LINE_USER_AGENT,
    },
  });
  await refundAttempt([key]);
  return {
    ok: true,
    confirmation: confirmationOf({
      userId: account.id,
      role: account.role,
      operation: input.operation,
      sessionToken,
    }),
  };
}

type ConsumeClient = Pick<typeof db, "session" | "platformStaff">;

export async function consumeStaffConfirmation(
  tx: ConsumeClient,
  confirmation: StaffConfirmation,
  operation: string,
): Promise<{ userId: string; role: StaffRole }> {
  const token = sessionTokens.get(confirmation);
  if (!token || confirmation.operation !== operation) {
    throw new StaffConfirmationExpired();
  }
  const staff = await tx.platformStaff.findFirst({
    where: { userId: confirmation.userId, disabledAt: null },
    select: { role: true },
  });
  if (!staff || staff.role !== COMMAND_LINE_STAFF_ROLE) {
    throw new StaffConfirmationExpired();
  }
  const now = new Date();
  const consumed = await tx.session.deleteMany({
    where: {
      token,
      userId: confirmation.userId,
      expiresAt: { gt: now },
      createdAt: {
        gt: new Date(
          now.getTime() - COMMAND_LINE_CONFIRMATION_MINUTES * 60_000,
        ),
      },
    },
  });
  if (consumed.count !== 1) throw new StaffConfirmationExpired();
  return { userId: confirmation.userId, role: COMMAND_LINE_STAFF_ROLE };
}

export async function discardStaffConfirmation(
  confirmation: StaffConfirmation,
): Promise<void> {
  const token = sessionTokens.get(confirmation);
  if (!token) return;
  sessionTokens.delete(confirmation);
  await deleteSessionByToken(token);
}
