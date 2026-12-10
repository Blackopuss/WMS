import "server-only";

import { newId } from "@/lib";
import {
  recordPlatformEvent,
  recordPlatformEventSafely,
} from "@/platform/audit";
import {
  consumeStaffConfirmation,
  type StaffConfirmation,
} from "@/platform/staff";
import { LOCKING_TRANSACTION, db } from "@/server";

export const GRANTED_WITH_ACTION = "entitlements.granted_with";
export const GRANTED_WITH_OPERATION = "mod-c1:derechos";

export type GrantedWithRun = {
  baseKey: string;
  confirmation: StaffConfirmation;
  correlationId?: string;
  systemAccount?: { name: string | null; sudoUser: string | null };
};

export type PlannedEntitlement = {
  id: string;
  organizationId: string;
  organizationName: string;
  key: string;
  validFrom: Date;
  validUntil: Date | null;
  subscriptionId: string | null;
};

export async function planModulesGrantedWith(
  baseKey: string,
  grantedKeys: readonly string[],
  options: { organizationIds?: readonly string[] } = {},
): Promise<PlannedEntitlement[]> {
  const base = await db.entitlement.findMany({
    where: {
      kind: "MODULE",
      key: baseKey,
      ...(options.organizationIds
        ? { organizationId: { in: [...options.organizationIds] } }
        : {}),
    },
    orderBy: { organizationId: "asc" },
    select: {
      organizationId: true,
      validFrom: true,
      validUntil: true,
      subscriptionId: true,
      organization: { select: { name: true } },
    },
  });
  if (base.length === 0) return [];
  const existing = await db.entitlement.findMany({
    where: {
      kind: "MODULE",
      key: { in: [...grantedKeys] },
      organizationId: { in: base.map((row) => row.organizationId) },
    },
    select: { organizationId: true, key: true },
  });
  const taken = new Set(
    existing.map((row) => `${row.organizationId}:${row.key}`),
  );
  return base.flatMap((row) =>
    grantedKeys
      .filter((key) => !taken.has(`${row.organizationId}:${key}`))
      .map((key) => ({
        id: newId(),
        organizationId: row.organizationId,
        organizationName: row.organization.name,
        key,
        validFrom: row.validFrom,
        validUntil: row.validUntil,
        subscriptionId: row.subscriptionId,
      })),
  );
}

export function insertStatementOf(row: PlannedEntitlement): string {
  const at = (date: Date | null) =>
    date === null
      ? "NULL"
      : `'${date.toISOString().replace("T", " ").replace("Z", "")}'`;
  const text = (value: string | null) =>
    value === null ? "NULL" : `'${value}'`;
  return (
    "INSERT INTO `entitlement` (`id`, `organizationId`, `kind`, `key`, `value`, `validFrom`, `validUntil`, `subscriptionId`, `createdAt`, `updatedAt`) " +
    `SELECT ${text(row.id)}, ${text(row.organizationId)}, 'MODULE', ${text(row.key)}, NULL, ${at(row.validFrom)}, ${at(row.validUntil)}, ${text(row.subscriptionId)}, NOW(3), NOW(3) ` +
    "FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `entitlement` " +
    `WHERE \`organizationId\` = ${text(row.organizationId)} AND \`kind\` = 'MODULE' AND \`key\` = ${text(row.key)});`
  );
}

type AppliedRow = PlannedEntitlement & { inserted: boolean };

function companiesOf(
  rows: readonly AppliedRow[] | readonly PlannedEntitlement[],
) {
  const byCompany = new Map<
    string,
    { id: string; nombre: string; agregados: string[]; yaExistian: string[] }
  >();
  for (const row of rows) {
    const company = byCompany.get(row.organizationId) ?? {
      id: row.organizationId,
      nombre: row.organizationName,
      agregados: [],
      yaExistian: [],
    };
    if (!("inserted" in row) || row.inserted) company.agregados.push(row.key);
    else company.yaExistian.push(row.key);
    byCompany.set(row.organizationId, company);
  }
  return [...byCompany.values()];
}

function executedBy(run: GrantedWithRun) {
  return {
    origen:
      "línea de comandos, con contraseña y segundo paso de una cuenta de personal",
    confirmadaEn: run.confirmation.confirmedAt,
    cuentaDelSistema: run.systemAccount?.name ?? null,
    cuentaConSudo: run.systemAccount?.sudoUser ?? null,
  };
}

async function insertPlanned(
  tx: Pick<typeof db, "$executeRaw">,
  row: PlannedEntitlement,
): Promise<boolean> {
  const count =
    await tx.$executeRaw`INSERT INTO \`entitlement\` (\`id\`, \`organizationId\`, \`kind\`, \`key\`, \`value\`, \`validFrom\`, \`validUntil\`, \`subscriptionId\`, \`createdAt\`, \`updatedAt\`) SELECT ${row.id}, ${row.organizationId}, 'MODULE', ${row.key}, NULL, ${row.validFrom}, ${row.validUntil}, ${row.subscriptionId}, NOW(3), NOW(3) FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM \`entitlement\` WHERE \`organizationId\` = ${row.organizationId} AND \`kind\` = 'MODULE' AND \`key\` = ${row.key})`;
  return count === 1;
}

export async function applyModulesGrantedWith(
  planned: readonly PlannedEntitlement[],
  run: GrantedWithRun,
): Promise<{
  inserted: number;
  skipped: number;
  correlationId: string;
  actorUserId: string;
}> {
  const correlationId = run.correlationId ?? newId();
  const startedAt = new Date();
  try {
    const applied = await db.$transaction(async (tx) => {
      const actor = await consumeStaffConfirmation(
        tx,
        run.confirmation,
        GRANTED_WITH_OPERATION,
      );
      const rows: AppliedRow[] = [];
      for (const row of planned) {
        rows.push({ ...row, inserted: await insertPlanned(tx, row) });
      }
      const inserted = rows.filter((row) => row.inserted).length;
      const companies = companiesOf(rows);
      for (const company of companies) {
        await recordPlatformEvent(tx, {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: GRANTED_WITH_ACTION,
          outcome: "SUCCESS",
          organizationId: company.id,
          target: { type: "organization", id: company.id },
          correlationId,
          metadata: {
            ...executedBy(run),
            ejecutadaEn: startedAt,
            base: run.baseKey,
            agregados: company.agregados,
            yaExistian: company.yaExistian,
            insertados: company.agregados.length,
            omitidos: company.yaExistian.length,
            resultado: "aplicada",
          },
        });
      }
      await recordPlatformEvent(tx, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: GRANTED_WITH_ACTION,
        outcome: "SUCCESS",
        target: { type: "entitlement_migration", id: correlationId },
        correlationId,
        metadata: {
          ...executedBy(run),
          ejecutadaEn: startedAt,
          base: run.baseKey,
          empresas: companies,
          insertados: inserted,
          omitidos: rows.length - inserted,
          resultado: "aplicada",
        },
      });
      return {
        inserted,
        skipped: rows.length - inserted,
        actorUserId: actor.userId,
      };
    }, LOCKING_TRANSACTION);
    return { ...applied, correlationId };
  } catch (error) {
    await recordPlatformEventSafely({
      actorUserId: run.confirmation.userId,
      actorRole: run.confirmation.role,
      action: GRANTED_WITH_ACTION,
      outcome: "FAILED",
      target: { type: "entitlement_migration", id: correlationId },
      correlationId,
      reason: "La migración falló y se revirtió: no se agregó ningún derecho.",
      metadata: {
        ...executedBy(run),
        ejecutadaEn: startedAt,
        base: run.baseKey,
        empresas: companiesOf(planned).map(({ id, nombre, agregados }) => ({
          id,
          nombre,
          planeados: agregados,
        })),
        insertados: 0,
        omitidos: 0,
        resultado: "revertida",
        error: error instanceof Error ? error.name : "desconocido",
      },
    });
    throw error;
  }
}
