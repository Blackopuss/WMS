import "server-only";

import type {
  ProducedDescription,
  ProducedOrigin,
  ProducedOriginClient,
  ProducedSlot,
} from "@/modules/inventory";
import { evidencePhotoLinks, type EvidencePhotoLink } from "@/platform/files";
import { notify } from "@/platform/notifications";

import { formatReportNumber } from "./lot-numbering-rules";
import { lineWaitOfReport } from "./make-to-order";
import { OUTPUT_VERIFIED_NOTICE } from "./notices";
import { formatProductionNumber } from "./order-states";
import { reachesProductionReport } from "./reports";

const labelOf = (orderNumber: number, reportNumber: number) =>
  `${formatProductionNumber(orderNumber)} · ${formatReportNumber(reportNumber)}`;

function outputsInSlot(slot: ProducedSlot) {
  return {
    kind: "OUTPUT" as const,
    productId: slot.productId,
    report: { reversedAt: null },
    movementLine: {
      locationId: slot.locationId,
      status: "INSPECTION" as const,
      lotId: slot.lotId,
    },
  };
}

async function pendingOf(client: ProducedOriginClient, slot: ProducedSlot) {
  const lines = await client.productionReportLine.findMany({
    where: outputsInSlot(slot),
    select: { id: true, quantity: true },
  });
  return lines.map((line) => ({
    lineId: line.id,
    quantity: line.quantity.toString(),
  }));
}

async function listOf(
  client: ProducedOriginClient,
  slot: ProducedSlot,
  page: { after: string | null; take: number },
) {
  const lines = await client.productionReportLine.findMany({
    where: outputsInSlot(slot),
    orderBy: { id: "asc" },
    take: page.take,
    ...(page.after ? { cursor: { id: page.after }, skip: 1 } : {}),
    select: {
      id: true,
      quantity: true,
      report: {
        select: {
          id: true,
          number: true,
          createdByUserId: true,
          order: { select: { number: true, areaLocationId: true } },
        },
      },
    },
  });
  return lines.map((line) => ({
    lineId: line.id,
    quantity: line.quantity.toString(),
    label: labelOf(line.report.order.number, line.report.number),
    reportId: line.report.id,
    reportedBy: line.report.createdByUserId,
    areaLocationId: line.report.order.areaLocationId,
  }));
}

async function describe(
  client: ProducedOriginClient,
  actor: { organizationId: string; userId: string },
  lineId: string,
): Promise<ProducedDescription | null> {
  const line = await client.productionReportLine.findFirst({
    where: { id: lineId },
    select: {
      report: {
        select: {
          id: true,
          number: true,
          createdByUserId: true,
          order: { select: { number: true } },
        },
      },
    },
  });
  if (!line) return null;
  const photos = await evidencePhotoLinks(
    actor,
    { kind: "production_report", id: line.report.id },
    { production_report: reachesProductionReport },
  ).catch(() => [] as EvidencePhotoLink[]);
  return {
    label: labelOf(line.report.order.number, line.report.number),
    reportId: line.report.id,
    href: `/produccion/reportes/${line.report.id}`,
    reportedBy: line.report.createdByUserId,
    photos,
  };
}

async function outputsOf(client: ProducedOriginClient, reportId: string) {
  const lines = await client.productionReportLine.findMany({
    where: { reportId, kind: "OUTPUT" },
    orderBy: { id: "asc" },
    select: {
      id: true,
      quantity: true,
      productId: true,
      report: { select: { reversedAt: true } },
      movementLine: { select: { locationId: true, lotId: true } },
    },
  });
  return lines.map((line) => ({
    lineId: line.id,
    productId: line.productId,
    quantity: line.quantity.toString(),
    reversed: line.report.reversedAt !== null,
    locationId: line.movementLine.locationId,
    lotId: line.movementLine.lotId,
  }));
}

async function reportedAtOf(
  client: ProducedOriginClient,
  lineIds: readonly string[],
) {
  if (lineIds.length === 0) return new Map<string, Date>();
  const lines = await client.productionReportLine.findMany({
    where: { id: { in: [...new Set(lineIds)] } },
    select: { id: true, report: { select: { createdAt: true } } },
  });
  return new Map(lines.map((line) => [line.id, line.report.createdAt]));
}

export const producedOrigin: ProducedOrigin = Object.freeze({
  pendingOf,
  listOf,
  describe,
  lineWaitOf: (client: ProducedOriginClient, reportId: string) =>
    lineWaitOfReport(client, reportId),
  verified: async (tx, fact) => {
    const report = await tx.productionReport.findFirst({
      where: { id: fact.reportId },
      select: {
        createdByUserId: true,
        order: { select: { areaLocationId: true } },
      },
    });
    if (!report) return;
    await notify(tx, OUTPUT_VERIFIED_NOTICE, {
      organizationId: fact.organizationId,
      actorUserId: fact.actorUserId,
      text: fact.text,
      href: fact.href,
      key: fact.key,
      to: {
        userIds: [report.createdByUserId],
        permissions: ["production.order.read"],
        locationId: report.order.areaLocationId,
      },
    });
  },
  outputsOf,
  reportedAtOf,
});
