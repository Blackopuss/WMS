import "server-only";

import { newId } from "@/lib";
import {
  LOCKING_TRANSACTION,
  forOrganization,
  lockRows,
  type TenantDb,
} from "@/server";

type Tx = Parameters<Parameters<TenantDb["$transaction"]>[0]>[0];

export const PRODUCTION_AREA_NAME = "Producción";

const NAMES = [PRODUCTION_AREA_NAME, "Área de producción"];

const activeAreaOf = (tx: Tx, facilityId: string) =>
  tx.location.findFirst({
    where: {
      facilityId,
      type: "PRODUCTION",
      archivedAt: null,
      isTransit: null,
    },
    orderBy: { id: "asc" },
    select: { id: true, name: true },
  });

async function freeRootName(tx: Tx, facilityId: string): Promise<string> {
  const taken = new Set(
    (
      await tx.location.findMany({
        where: { facilityId, parentId: null },
        select: { name: true },
      })
    ).map((row) => row.name),
  );
  for (const name of NAMES) if (!taken.has(name)) return name;
  for (let number = 2; ; number++) {
    const name = `${PRODUCTION_AREA_NAME} ${number}`;
    if (!taken.has(name)) return name;
  }
}

export async function ensureProductionArea(
  tx: Tx,
  organizationId: string,
  facilityId: string,
): Promise<{ id: string; name: string } | null> {
  const existing = await activeAreaOf(tx, facilityId);
  if (existing) return existing;
  const [locked] = await lockRows(tx, "facility", [facilityId]);
  if (!locked) {
    throw new Error(`Company ${organizationId} has no warehouse ${facilityId}`);
  }
  const facility = await tx.facility.findFirst({
    where: { id: locked },
    select: { archivedAt: true },
  });
  if (!facility || facility.archivedAt) return null;
  const again = await activeAreaOf(tx, facilityId);
  if (again) return again;
  const level = await tx.locationLevel.findFirst({
    where: { facilityId },
    orderBy: { depth: "asc" },
    select: { id: true },
  });
  if (!level) throw new Error(`Warehouse ${facilityId} has no levels`);
  const name = await freeRootName(tx, facilityId);
  const id = newId();
  await tx.location.create({
    data: {
      id,
      organizationId,
      facilityId,
      name,
      levelId: level.id,
      type: "PRODUCTION",
    },
  });
  return { id, name };
}

export async function productionAreaWhenNone(
  organizationId: string,
  facilityId: string,
): Promise<string | null> {
  const client = forOrganization(organizationId);
  const any = await client.location.findFirst({
    where: {
      facilityId,
      type: "PRODUCTION",
      archivedAt: null,
      isTransit: null,
    },
    select: { id: true },
  });
  if (any) return null;
  const area = await client.$transaction(
    (tx) => ensureProductionArea(tx, organizationId, facilityId),
    LOCKING_TRANSACTION,
  );
  return area?.id ?? null;
}
