import "server-only";

import type { EvidencePhotoLink } from "@/platform/files";
import type { TenantDb } from "@/server";

import type { InventoryActor } from "./movements";

type Tx = Parameters<Parameters<TenantDb["$transaction"]>[0]>[0];
export type ProducedOriginClient = TenantDb | Tx;

export type ProducedSlot = {
  productId: string;
  locationId: string;
  lotId: string | null;
};

export type ProducedOutput = { lineId: string; quantity: string };

export type ProducedOriginLine = ProducedOutput & {
  label: string;
  reportId: string;
  reportedBy: string;
  areaLocationId: string;
};

export type ProducedDescription = {
  label: string;
  reportId: string;
  href: string;
  reportedBy: string;
  photos: EvidencePhotoLink[];
};

export type ProducedReportOutput = {
  lineId: string;
  productId: string;
  quantity: string;
  reversed: boolean;
  locationId: string;
  lotId: string | null;
};

export type ProducedVerification = {
  organizationId: string;
  actorUserId: string;
  reportId: string;
  text: string;
  href: string;
  key: string;
};

export type ProducedOrigin = {
  pendingOf(
    client: ProducedOriginClient,
    slot: ProducedSlot,
  ): Promise<ProducedOutput[]>;
  listOf(
    client: ProducedOriginClient,
    slot: ProducedSlot,
    page: { after: string | null; take: number },
  ): Promise<ProducedOriginLine[]>;
  describe(
    client: ProducedOriginClient,
    actor: InventoryActor,
    lineId: string,
  ): Promise<ProducedDescription | null>;
  lineWaitOf(
    client: ProducedOriginClient,
    reportId: string,
  ): Promise<string | null>;
  verified(tx: Tx, fact: ProducedVerification): Promise<void>;
  outputsOf(
    client: ProducedOriginClient,
    reportId: string,
  ): Promise<ProducedReportOutput[]>;
  reportedAtOf(
    client: ProducedOriginClient,
    lineIds: readonly string[],
  ): Promise<Map<string, Date>>;
};

export const NO_PRODUCED_ORIGIN: ProducedOrigin = Object.freeze({
  pendingOf: async () => [],
  listOf: async () => [],
  describe: async () => null,
  lineWaitOf: async () => null,
  verified: async () => {},
  outputsOf: async () => [],
  reportedAtOf: async () => new Map<string, Date>(),
});
