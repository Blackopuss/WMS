// Platform staff (MOD-09, WMS-105, ADR 0096): who may use the internal
// console (/interno) and with what role. There is no screen to grant this
// on purpose (nobody can raise their own privileges from the application);
// it is done here, by someone with access to the database. Every change is
// written to the platform audit log with no actor (the command line).
// Usage:
//   npm run staff -- list
//   npm run staff -- add correo@ejemplo.mx <ADMIN|SUPPORT|BILLING|VIEWER>
//   npm run staff -- role correo@ejemplo.mx <ADMIN|SUPPORT|BILLING|VIEWER>
//   npm run staff -- remove correo@ejemplo.mx
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const ROLES = ["ADMIN", "SUPPORT", "BILLING", "VIEWER"] as const;
type Role = (typeof ROLES)[number];

const [command, rawEmail, rawRole] = process.argv.slice(2);
const email = (rawEmail ?? "").trim().toLowerCase();
const role = (rawRole ?? "").trim().toUpperCase();

// Imported after the environment is loaded.
const { db } = await import("@/server/db");

const USAGE =
  "Uso: npm run staff -- list | add <correo> <rol> | role <correo> <rol> | remove <correo>\n" +
  `Roles: ${ROLES.join(", ")}.`;

function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/** The platform audit log, append-only: who of the staff changed. */
async function logChange(
  client: Pick<typeof db, "platformAuditEvent">,
  action: "staff.added" | "staff.role_changed" | "staff.removed",
  userId: string,
  metadata: Record<string, string | null>,
): Promise<void> {
  await client.platformAuditEvent.create({
    data: {
      id: randomUUID(),
      actorUserId: null,
      actorRole: null,
      action,
      outcome: "SUCCESS",
      targetType: "platform_staff",
      targetId: userId,
      correlationId: randomUUID(),
      metadata,
    },
  });
}

async function main(): Promise<number> {
  if (command === "list") {
    const rows = await db.platformStaff.findMany({
      include: { user: { select: { email: true, twoFactorEnabled: true } } },
      orderBy: { createdAt: "asc" },
    });
    if (rows.length === 0) console.log("No hay personal de plataforma.");
    for (const row of rows) {
      console.log(
        `${row.user.email}  ${row.role}  ${row.disabledAt ? "retirado" : "activo"}  MFA ${row.user.twoFactorEnabled ? "activa" : "pendiente"}`,
      );
    }
    return 0;
  }
  if (!["add", "role", "remove"].includes(command ?? "") || !email) {
    console.error(USAGE);
    return 1;
  }
  if ((command === "add" || command === "role") && !isRole(role)) {
    console.error(`Falta el rol o no existe. ${USAGE}`);
    return 1;
  }
  const user = await db.user.findUnique({ where: { email } });
  if (!user) {
    console.error(`No existe una cuenta con el correo ${email}.`);
    return 1;
  }
  const before = await db.platformStaff.findUnique({
    where: { userId: user.id },
  });

  if (command === "add") {
    // The change and its record exist together, or neither does.
    await db.$transaction(async (tx) => {
      await tx.platformStaff.upsert({
        where: { userId: user.id },
        update: { disabledAt: null, role: role as Role },
        create: { userId: user.id, role: role as Role },
      });
      await logChange(tx, "staff.added", user.id, {
        rol: role,
        rolAnterior: before && !before.disabledAt ? before.role : null,
      });
    });
    console.log(
      `${email} ahora es personal de plataforma con el rol ${role} (base ${process.env.DATABASE_NAME}).` +
        (user.twoFactorEnabled
          ? ""
          : " Debe activar la verificación en dos pasos para entrar a /interno."),
    );
    return 0;
  }
  if (command === "role") {
    if (!before || before.disabledAt) {
      console.error(`${email} no es personal de plataforma activo.`);
      return 1;
    }
    await db.$transaction(async (tx) => {
      await tx.platformStaff.update({
        where: { userId: user.id },
        data: { role: role as Role },
      });
      await logChange(tx, "staff.role_changed", user.id, {
        rol: role,
        rolAnterior: before.role,
      });
    });
    console.log(`${email} ahora tiene el rol ${role}.`);
    return 0;
  }
  const updated = await db.$transaction(async (tx) => {
    const result = await tx.platformStaff.updateMany({
      where: { userId: user.id, disabledAt: null },
      data: { disabledAt: new Date() },
    });
    if (result.count === 1) {
      await logChange(tx, "staff.removed", user.id, {
        rolAnterior: before?.role ?? null,
      });
    }
    return result;
  });
  console.log(
    updated.count === 1
      ? `${email} ya no es personal de plataforma.`
      : `${email} no era personal de plataforma.`,
  );
  return 0;
}

const code = await main();
await db.$disconnect();
process.exit(code);
