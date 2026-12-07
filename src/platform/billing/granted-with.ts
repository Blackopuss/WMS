import "server-only";

import { newId } from "@/lib";
import { db } from "@/server";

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

export async function applyModulesGrantedWith(
  planned: readonly PlannedEntitlement[],
): Promise<{ inserted: number; skipped: number }> {
  let inserted = 0;
  for (const row of planned) {
    inserted +=
      await db.$executeRaw`INSERT INTO \`entitlement\` (\`id\`, \`organizationId\`, \`kind\`, \`key\`, \`value\`, \`validFrom\`, \`validUntil\`, \`subscriptionId\`, \`createdAt\`, \`updatedAt\`) SELECT ${row.id}, ${row.organizationId}, 'MODULE', ${row.key}, NULL, ${row.validFrom}, ${row.validUntil}, ${row.subscriptionId}, NOW(3), NOW(3) FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM \`entitlement\` WHERE \`organizationId\` = ${row.organizationId} AND \`kind\` = 'MODULE' AND \`key\` = ${row.key})`;
  }
  return { inserted, skipped: planned.length - inserted };
}
