import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Each attempt runs scrypt (slow on purpose): the 20-attempt tests get 60 s.

import {
  auth,
  registerUser,
  resendVerification,
  signIn,
} from "@/platform/auth";
// Not in index.ts: the cookie is set by the sign-in itself.
import {
  KNOWN_DEVICE_COOKIE,
  knownDeviceCookieValue,
} from "@/platform/auth/known-device";
import { db } from "@/server";

// PLT-06: brute force is blocked per account and per IP, without revealing
// whether an account exists, and limits expire.

const password = "una-frase-larga-y-segura";
const stamp = Date.now();
const victim = `victima.${stamp}@example.test`;
const bystander = `tercero.${stamp}@example.test`;
const owner = `duena.${stamp}@example.test`;
const from = (ip: string) => new Headers({ "x-forwarded-for": ip });

beforeAll(async () => {
  for (const email of [victim, bystander, owner]) {
    await auth.api.signUpEmail({ body: { name: "Límite", email, password } });
    await db.user.update({ where: { email }, data: { emailVerified: true } });
  }
});

afterAll(async () => {
  await db.$disconnect();
});

/** Moves every counter into the past, as if the block had expired. */
async function expireLimits() {
  await db.$executeRawUnsafe(
    "UPDATE auth_throttle SET windowStart = UTC_TIMESTAMP(3) - INTERVAL 2 HOUR, blockedUntil = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND",
  );
}

describe("per-account limit", () => {
  it("blocks an account after 5 failures, even with the right password", async () => {
    for (let i = 0; i < 5; i++) {
      // Different IPs: the account limit applies regardless of origin.
      const result = await signIn(
        { email: victim, password: "mala-123456" },
        from(`10.0.0.${i + 1}`),
      );
      expect(result).toEqual({ ok: false, reason: "invalid" });
    }
    const blocked = await signIn(
      { email: victim, password },
      from("10.0.0.99"),
    );
    expect(blocked).toMatchObject({ ok: false, reason: "throttled" });
    expect(
      blocked.ok === false && "message" in blocked && blocked.message,
    ).toMatch(/Demasiados intentos\. Espera 15 minutos/);
  });

  it("does not affect other accounts", async () => {
    expect(
      await signIn({ email: bystander, password }, from("10.0.0.50")),
    ).toEqual({ ok: true });
  });

  it("treats an unknown email exactly like an existing one", async () => {
    const ghost = `fantasma.${stamp}@example.test`;
    for (let i = 0; i < 5; i++) {
      expect(
        await signIn(
          { email: ghost, password: "mala-123456" },
          from(`10.1.0.${i + 1}`),
        ),
      ).toEqual({ ok: false, reason: "invalid" });
    }
    expect(
      await signIn({ email: ghost, password }, from("10.1.0.99")),
    ).toMatchObject({
      ok: false,
      reason: "throttled",
    });
  });

  it("lets the account in again once the block expires, and resets on success", async () => {
    await expireLimits();
    expect(
      await signIn({ email: victim, password }, from("10.0.0.99")),
    ).toEqual({ ok: true });
    const rows = await db.authThrottle.findMany({
      where: { key: { startsWith: "signin:acct:" } },
    });
    expect(rows.some((r) => r.key.includes(victim))).toBe(false); // emails are hashed
  });
});

// WMS-95 (security audit WMS-SEC-03): a stranger who knows an email can
// block it with five wrong passwords, but not keep its owner out of the
// devices where they already signed in.
describe("known devices", () => {
  const withDevice = (ip: string, cookie: string) =>
    new Headers({
      "x-forwarded-for": ip,
      cookie: `otra=1; ${KNOWN_DEVICE_COOKIE}=${cookie}`,
    });

  it("lets the owner in from a known device while the email is blocked", async () => {
    const known = knownDeviceCookieValue(owner, undefined);
    for (let i = 0; i < 5; i++) {
      expect(
        await signIn(
          { email: owner, password: "mala-123456" },
          from(`10.7.0.${i + 1}`),
        ),
      ).toEqual({ ok: false, reason: "invalid" });
    }
    // Blocked for anyone without the device: guessing still stops here.
    expect(
      await signIn({ email: owner, password }, from("10.7.0.50")),
    ).toMatchObject({ ok: false, reason: "throttled" });
    // A device remembered for another email, or a forged one, does not help.
    const other = knownDeviceCookieValue(bystander, undefined);
    const forged = `${known.slice(0, 23)}${"A".repeat(43)}`;
    for (const cookie of [other, forged]) {
      expect(
        await signIn(
          { email: owner, password },
          withDevice("10.7.0.51", cookie),
        ),
      ).toMatchObject({ ok: false, reason: "throttled" });
    }
    // The owner's own device: in.
    expect(
      await signIn({ email: owner, password }, withDevice("10.7.0.52", known)),
    ).toEqual({ ok: true });
  });

  it("still limits wrong passwords on a known device", async () => {
    const known = knownDeviceCookieValue(owner, undefined);
    for (let i = 0; i < 5; i++) {
      expect(
        await signIn(
          { email: owner, password: "mala-123456" },
          withDevice(`10.8.0.${i + 1}`, known),
        ),
      ).toEqual({ ok: false, reason: "invalid" });
    }
    expect(
      await signIn({ email: owner, password }, withDevice("10.8.0.50", known)),
    ).toMatchObject({ ok: false, reason: "throttled" });
  });

  it("keeps one entry per account, newest first, up to five", () => {
    let cookie: string | undefined;
    const emails = Array.from(
      { length: 7 },
      (_, i) => `cuenta.${i}.${stamp}@example.test`,
    );
    for (const email of emails) cookie = knownDeviceCookieValue(email, cookie);
    expect(cookie!.split(",")).toHaveLength(5);
    // Signing in again with a remembered account keeps its nonce.
    const again = knownDeviceCookieValue(emails[6]!, cookie);
    expect(again.split(",")[0]).toBe(cookie!.split(",")[0]);
  });
});

describe("client IP", () => {
  it("takes what the proxy saw, not what the client wrote first", async () => {
    const { clientIp } = await import("@/platform/auth");
    expect(clientIp(from("198.51.100.9"))).toBe("198.51.100.9");
    // The client forged the first entry; the proxy appended the real one.
    expect(clientIp(from("1.2.3.4, 198.51.100.9"))).toBe("198.51.100.9");
    expect(clientIp(new Headers())).toBe("unknown");
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.7" }))).toBe(
      "unknown",
    );
  });
});

describe("attempts sent all at once (security audit)", () => {
  it("evaluates at most 5 guesses, even the right one among 20", async () => {
    await expireLimits();
    const email = `rafaga.${stamp}@example.test`;
    await auth.api.signUpEmail({ body: { name: "Ráfaga", email, password } });
    await db.user.update({ where: { email }, data: { emailVerified: true } });
    // The right password goes last: it must not get through the burst.
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        signIn(
          { email, password: i === 19 ? password : `mala-${i}-123456` },
          from(`10.9.${i}.1`),
        ),
      ),
    );
    const tally = (reason: string) =>
      results.filter((r) => !r.ok && r.reason === reason).length;
    const passed = results.filter((r) => r.ok).length;
    expect(tally("invalid") + passed).toBeLessThanOrEqual(5);
    expect(tally("throttled")).toBeGreaterThanOrEqual(15);
    if (passed === 0) {
      // Once blocked, even the right password waits.
      expect(
        await signIn({ email, password }, from("10.9.99.1")),
      ).toMatchObject({ ok: false, reason: "throttled" });
    }
  }, 120_000);

  it("a code used once cannot open two sessions at once", async () => {
    const { reserveAttempt, throttleKeys } = await import("@/platform/auth");
    const key = throttleKeys.totpUsed(`usuario.${stamp}`, "123456");
    const claims = await Promise.all(
      Array.from({ length: 10 }, () => reserveAttempt([key])),
    );
    expect(claims.filter((wait) => wait === 0)).toHaveLength(1);
  });
});

describe("per-IP limit", () => {
  it("blocks an IP after 20 failures across different emails", async () => {
    await expireLimits();
    for (let i = 0; i < 20; i++) {
      await signIn(
        { email: `intento${i}.${stamp}@example.test`, password: "x" },
        from("203.0.113.7"),
      );
    }
    expect(
      await signIn({ email: bystander, password }, from("203.0.113.7")),
    ).toMatchObject({
      ok: false,
      reason: "throttled",
    });
    expect(
      await signIn({ email: bystander, password }, from("203.0.113.8")),
    ).toEqual({
      ok: true,
    });
  }, 60_000);
});

describe("registration and verification emails", () => {
  it("limits registrations per IP", async () => {
    await expireLimits();
    for (let i = 0; i < 10; i++) {
      await registerUser(
        {
          name: "Masivo",
          email: `masivo${i}.${stamp}@example.test`,
          password,
          acceptLegal: true,
        },
        from("198.51.100.4"),
      );
    }
    const blocked = await registerUser(
      {
        name: "Masivo",
        email: `masivo-extra.${stamp}@example.test`,
        password,
        acceptLegal: true,
      },
      from("198.51.100.4"),
    );
    expect(blocked.ok).toBe(false);
    expect(!blocked.ok && blocked.formError).toMatch(/Demasiados intentos/);
  });

  it("limits registrations per address", async () => {
    await expireLimits();
    const email = `repetido.${stamp}@example.test`;
    for (let i = 0; i < 3; i++) {
      expect(
        await registerUser(
          { name: "Repetido", email, password, acceptLegal: true },
          from(`192.0.3.${i}`),
        ),
      ).toEqual({ ok: true });
    }
    const blocked = await registerUser(
      { name: "Repetido", email, password, acceptLegal: true },
      from("192.0.3.200"),
    );
    expect(!blocked.ok && blocked.formError).toMatch(/Demasiados intentos/);
  });

  it("limits verification emails per address", async () => {
    await expireLimits();
    for (let i = 0; i < 3; i++) {
      expect(
        await resendVerification({ email: victim }, from(`192.0.2.${i}`)),
      ).toEqual({
        ok: true,
      });
    }
    const blocked = await resendVerification(
      { email: victim },
      from("192.0.2.200"),
    );
    expect(blocked.ok).toBe(false);
  });
});

describe("Better Auth HTTP endpoints", () => {
  it("rate-limits /api/auth/sign-in/email per IP", async () => {
    const base = process.env.BETTER_AUTH_URL!;
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      const response = await auth.handler(
        new Request(`${base}/api/auth/sign-in/email`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: new URL(base).origin,
            "x-forwarded-for": "198.51.100.77",
          },
          body: JSON.stringify({ email: bystander, password: "mala-123456" }),
        }),
      );
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 20).every((s) => s === 401)).toBe(true);
    expect(statuses[20]).toBe(429);
  }, 60_000);
});
