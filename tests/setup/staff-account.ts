import { createHmac } from "node:crypto";

import {
  auth,
  confirmTotpEnrollment,
  startTotpEnrollment,
} from "@/platform/auth";
import { db } from "@/server";

export const STAFF_PASSWORD = "una-frase-larga-de-personal";

let counter = 0;
const stamp = Date.now();

export function totpCode(base32Secret: string, stepOffset = 0): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of base32Secret.replace(/=+$/, "")) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset));
  const mac = createHmac("sha1", key).update(step).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  return ((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000)
    .toString()
    .padStart(6, "0");
}

function cookieFrom(response: Response, name: string): string {
  return (
    response.headers
      .getSetCookie()
      .find((c) => c.includes(`${name}=`) && !c.includes("Max-Age=0"))
      ?.split(";")[0] ?? ""
  );
}

export type StaffAccount = {
  userId: string;
  email: string;
  secret: string | null;
};

export async function staffAccount(
  role: "ADMIN" | "SUPPORT" | "BILLING" | "VIEWER" | null,
  options: { mfa?: boolean; label?: string } = {},
): Promise<StaffAccount> {
  const email = `${options.label ?? "personal"}.${++counter}.cli.${stamp}@example.test`;
  await auth.api.signUpEmail({
    body: { name: "Personal", email, password: STAFF_PASSWORD },
  });
  const user = await db.user.update({
    where: { email },
    data: { emailVerified: true },
  });
  if (role) {
    await db.platformStaff.create({ data: { userId: user.id, role } });
  }
  if (options.mfa === false) {
    return { userId: user.id, email, secret: null };
  }
  const signedIn = await auth.api.signInEmail({
    body: { email, password: STAFF_PASSWORD },
    asResponse: true,
  });
  const headers = new Headers({
    "x-forwarded-for": `10.91.${counter % 250}.1`,
    cookie: cookieFrom(signedIn, "better-auth.session_token"),
  });
  const started = await startTotpEnrollment(
    user.id,
    { password: STAFF_PASSWORD },
    headers,
  );
  if (!started.ok) throw new Error(started.error);
  const confirmed = await confirmTotpEnrollment(
    user.id,
    { code: totpCode(started.secret, -1) },
    headers,
  );
  if (!confirmed.ok) throw new Error(confirmed.error);
  await db.session.deleteMany({ where: { userId: user.id } });
  return { userId: user.id, email, secret: started.secret };
}
