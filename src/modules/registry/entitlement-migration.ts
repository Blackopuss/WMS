import { newId } from "@/lib";
import { db } from "@/server";

export const MODULES_GRANTED_WITH_INVENTORY = [
  "warehouse",
  "analytics",
] as const;

export type PlannedEntitlement = {
  id: string;
  organizationId: string;
  organizationName: string;
  key: (typeof MODULES_GRANTED_WITH_INVENTORY)[number];
  validFrom: Date;
  validUntil: Date | null;
  subscriptionId: string | null;
};

export async function planEntitlementsOfModC1(): Promise<PlannedEntitlement[]> {
  const inventory = await db.entitlement.findMany({
    where: { kind: "MODULE", key: "inventory" },
    orderBy: { organizationId: "asc" },
    select: {
      organizationId: true,
      validFrom: true,
      validUntil: true,
      subscriptionId: true,
      organization: { select: { name: true } },
    },
  });
  if (inventory.length === 0) return [];
  const existing = await db.entitlement.findMany({
    where: {
      kind: "MODULE",
      key: { in: [...MODULES_GRANTED_WITH_INVENTORY] },
      organizationId: { in: inventory.map((row) => row.organizationId) },
    },
    select: { organizationId: true, key: true },
  });
  const taken = new Set(
    existing.map((row) => `${row.organizationId}:${row.key}`),
  );
  return inventory.flatMap((row) =>
    MODULES_GRANTED_WITH_INVENTORY.filter(
      (key) => !taken.has(`${row.organizationId}:${key}`),
    ).map((key) => ({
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

export async function applyEntitlementsOfModC1(
  planned: readonly PlannedEntitlement[],
): Promise<{ inserted: number; skipped: number }> {
  let inserted = 0;
  for (const row of planned) {
    inserted +=
      await db.$executeRaw`INSERT INTO \`entitlement\` (\`id\`, \`organizationId\`, \`kind\`, \`key\`, \`value\`, \`validFrom\`, \`validUntil\`, \`subscriptionId\`, \`createdAt\`, \`updatedAt\`) SELECT ${row.id}, ${row.organizationId}, 'MODULE', ${row.key}, NULL, ${row.validFrom}, ${row.validUntil}, ${row.subscriptionId}, NOW(3), NOW(3) FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM \`entitlement\` WHERE \`organizationId\` = ${row.organizationId} AND \`kind\` = 'MODULE' AND \`key\` = ${row.key})`;
  }
  return { inserted, skipped: planned.length - inserted };
}
