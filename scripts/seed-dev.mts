// Development data (PLT-04): a verified demo account that owns a demo
// organization, so the app can be used and checked locally. As a titular it
// must use MFA (PLT-08B): it gets the TOTP secret from DEMO_TOTP_SECRET
// (`npm run demo:codigo` prints the current code).
// Usage: npm run db:seed   (idempotent; refuses to run outside *_dev)
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const database = process.env.DATABASE_NAME ?? "";
if (process.env.NODE_ENV === "production" || !database.endsWith("_dev")) {
  console.error(
    `db:seed solo corre en una base *_dev (actual: "${database}").`,
  );
  process.exit(1);
}

const email = (process.env.DEMO_EMAIL ?? "demo@almacen.test").toLowerCase();
const password = process.env.DEMO_PASSWORD;
if (!password) {
  console.error("Falta DEMO_PASSWORD en .env.local (npm run env:setup).");
  process.exit(1);
}

const totpSecret = process.env.DEMO_TOTP_SECRET;
if (!totpSecret) {
  console.error("Falta DEMO_TOTP_SECRET en .env.local (npm run env:setup).");
  process.exit(1);
}

// Imported after the environment is loaded.
const { newId } = await import("@/lib");
const { hashPassword } = await import("@/platform/auth/password");
const { db } = await import("@/server/db");
const { ensureDefaultLocation } =
  await import("@/platform/locations/bootstrap");
const { symmetricEncrypt } = await import("better-auth/crypto");
const { generateBackupCodes } = await import("@/platform/auth/backup-codes");
const { base32 } = await import("./totp.mjs");
const { LEGAL_DOCUMENTS, LEGAL_DOCUMENT_IDS } =
  await import("@/platform/legal/documents");

const hash = await hashPassword(password);
const now = new Date();

const user = await db.user.upsert({
  where: { email },
  update: { emailVerified: true, name: "Demo Almacén" },
  create: { id: newId(), email, name: "Demo Almacén", emailVerified: true },
});

// The demo account has accepted the current legal documents (PIL-09), so
// it goes straight to the app; re-seed after bumping a version.
await db.legalAcceptance.createMany({
  data: LEGAL_DOCUMENT_IDS.map((document) => ({
    id: newId(),
    userId: user.id,
    document,
    version: LEGAL_DOCUMENTS[document].version,
  })),
  skipDuplicates: true,
});

const credential = await db.account.findFirst({
  where: { userId: user.id, providerId: "credential" },
});
if (credential) {
  await db.account.update({
    where: { id: credential.id },
    data: { password: hash, updatedAt: now },
  });
} else {
  await db.account.create({
    data: {
      id: newId(),
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: hash,
    },
  });
}

await db.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT id FROM user WHERE id = ${user.id} FOR UPDATE`;
  // Before the WMS was general it was «Ferretería Demo»: renamed, not duplicated.
  const existing = await tx.organization.findFirst({
    where: {
      ownerUserId: user.id,
      name: { in: ["Empresa Demo", "Ferretería Demo"] },
    },
  });
  if (existing && existing.name !== "Empresa Demo") {
    await tx.organization.update({
      where: { id: existing.id },
      data: { name: "Empresa Demo" },
    });
  }
  const organization =
    existing ??
    (await tx.organization.create({
      data: {
        id: newId(),
        name: "Empresa Demo",
        ownerUserId: user.id,
        memberships: { create: { id: newId(), userId: user.id } },
      },
    }));
  await ensureDefaultLocation(tx, organization.id);
});

// MFA with the known secret, encrypted like Better Auth does. Backup codes
// are random: generate new ones in Configuración to see them.
const key = process.env.BETTER_AUTH_SECRET ?? "";
const mfa = {
  secret: await symmetricEncrypt({ key, data: totpSecret }),
  backupCodes: await symmetricEncrypt({
    key,
    data: JSON.stringify(generateBackupCodes()),
  }),
  verified: true,
  failedVerificationCount: 0,
  lockedUntil: null,
};
await db.twoFactor.upsert({
  where: { userId: user.id },
  update: mfa,
  create: { id: newId(), userId: user.id, ...mfa },
});
await db.user.update({
  where: { id: user.id },
  data: { twoFactorEnabled: true },
});

// What the demo company may use (MOD-05): Inventario and Compras
// with the 1,000-product tier, so every screen is reachable locally.
const demo = await db.organization.findFirstOrThrow({
  where: { ownerUserId: user.id, name: "Empresa Demo" },
});
for (const grant of [
  { kind: "MODULE" as const, key: "inventory", value: null },
  { kind: "MODULE" as const, key: "warehouse", value: null },
  { kind: "MODULE" as const, key: "analytics", value: null },
  { kind: "MODULE" as const, key: "purchasing", value: null },
  // Producción and Calidad (WMS-78C), so their screens are reachable too.
  { kind: "MODULE" as const, key: "production", value: null },
  { kind: "MODULE" as const, key: "quality", value: null },
  { kind: "LIMIT" as const, key: "active_products", value: 1000 },
  { kind: "LIMIT" as const, key: "users", value: 5 },
  // Several warehouses (WMS-18), so the switcher can be tried locally.
  { kind: "LIMIT" as const, key: "facilities", value: 3 },
]) {
  await db.entitlement.upsert({
    where: {
      organizationId_kind_key: {
        organizationId: demo.id,
        kind: grant.kind,
        key: grant.key,
      },
    },
    update: { value: grant.value, validUntil: null },
    create: {
      id: newId(),
      organizationId: demo.id,
      ...grant,
      validFrom: now,
    },
  });
}

console.log(
  `Cuenta demo lista: ${email} (contraseña en .env.local → DEMO_PASSWORD)`,
);
console.log(
  `Verificación en dos pasos: agrega la clave ${base32(totpSecret)} a tu app o usa npm run demo:codigo`,
);
await db.$disconnect();
