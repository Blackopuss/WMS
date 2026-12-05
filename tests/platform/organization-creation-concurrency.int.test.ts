import { afterAll, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import { createOrganization } from "@/platform/tenancy";
import { db } from "@/server";

const stamp = Date.now();
let accounts = 0;

async function newOwners(count: number): Promise<string[]> {
  const owners: string[] = [];
  for (let position = 0; position < count; position += 1) {
    accounts += 1;
    const user = await db.user.create({
      data: {
        id: newId(),
        name: `Titular ${accounts}`,
        email: `alta.simultanea.${accounts}.${stamp}@example.test`,
        emailVerified: true,
      },
    });
    owners.push(user.id);
  }
  return owners;
}

type Round = { owners: string[]; failures: string[]; created: string[] };

async function createAtOnce(size: number): Promise<Round> {
  const owners = await newOwners(size);
  const results = await Promise.allSettled(
    owners.map((owner, position) =>
      createOrganization(owner, {
        name: `Alta simultánea ${size}-${position}`,
        timeZone: "",
      }),
    ),
  );
  const failures: string[] = [];
  const created: string[] = [];
  for (const result of results) {
    if (result.status === "rejected") {
      const lines = String(result.reason?.message ?? result.reason)
        .trim()
        .split("\n");
      failures.push(lines.at(-1) ?? "");
    } else if (result.value.ok) {
      created.push(result.value.organizationId);
    } else {
      failures.push(JSON.stringify(result.value));
    }
  }
  return { owners, failures, created };
}

async function shapeOf(organizationId: string) {
  const where = { organizationId };
  const [facilities, levels, locations, memberships, events] =
    await Promise.all([
      db.facility.findMany({ where }),
      db.locationLevel.count({ where }),
      db.location.findMany({ where }),
      db.membership.findMany({ where }),
      db.auditEvent.count({
        where: { ...where, action: "organization.created" },
      }),
    ]);
  return {
    facilities: facilities.map((facility) => ({
      isDefault: facility.isDefault,
      archived: facility.archivedAt !== null,
    })),
    levels,
    locations: locations.map((location) => ({
      name: location.name,
      isDefault: location.isDefault,
      inItsFacility: location.facilityId === facilities[0]?.id,
      parentId: location.parentId,
      archived: location.archivedAt !== null,
    })),
    memberships: memberships.map((membership) => membership.status),
    events,
  };
}

const COMPLETE = {
  facilities: [{ isDefault: true, archived: false }],
  levels: 3,
  locations: [
    {
      name: "General",
      isDefault: true,
      inItsFacility: true,
      parentId: null,
      archived: false,
    },
  ],
  memberships: ["ACTIVE"],
  events: 1,
};

const ROUNDS: readonly (readonly [size: number, rounds: number])[] = [
  [2, 30],
  [4, 10],
  [8, 6],
  [16, 3],
];

afterAll(() => db.$disconnect());

describe("companies created at the same instant (D-03)", () => {
  it.each(ROUNDS)(
    "%i at once, %i rounds: every company is created, whole, and none is left halfway",
    async (size, rounds) => {
      for (let round = 0; round < rounds; round += 1) {
        const { owners, failures, created } = await createAtOnce(size);
        expect(failures, `round ${round + 1} of ${size} at once`).toEqual([]);
        expect(created).toHaveLength(size);
        expect(new Set(created).size).toBe(size);

        const companies = await db.organization.findMany({
          where: { ownerUserId: { in: owners } },
          select: { id: true, ownerUserId: true },
        });
        expect(companies.map((company) => company.id).sort()).toEqual(
          [...created].sort(),
        );
        expect(companies.map((company) => company.ownerUserId).sort()).toEqual(
          [...owners].sort(),
        );

        for (const organizationId of created) {
          expect(await shapeOf(organizationId), organizationId).toEqual(
            COMPLETE,
          );
        }
        const memberships = await db.membership.findMany({
          where: { userId: { in: owners } },
          select: { userId: true, organizationId: true },
        });
        expect(memberships).toHaveLength(size);
        for (const membership of memberships) {
          const company = companies.find(
            (each) => each.id === membership.organizationId,
          );
          expect(company?.ownerUserId).toBe(membership.userId);
        }
      }
    },
    180_000,
  );
});
