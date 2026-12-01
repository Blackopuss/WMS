import "server-only";

import { dec, newId, type Decimal } from "@/lib";
import {
  REWORK_SOURCE_STATUSES,
  STOCK_STATUS_LABELS,
  formatStock,
  heldStock,
  parseSerialList,
  serialCountProblem,
  type ReworkSourceStatus,
} from "@/modules/inventory";
import { recordAuditEvent } from "@/platform/audit";
import { assertModulePermission } from "@/platform/billing";
import { parseQuantity } from "@/platform/catalog";
import {
  LOCATION_PARENTS,
  activeFacilityOf,
  isLimited,
  locationPath,
  locationScopeWhere,
  locationsOutOfScope,
} from "@/platform/locations";
import { setProcessPlace, startProcess } from "@/platform/processes";
import { forOrganization, type TenantDb } from "@/server";

import { PRODUCTION_ORDER_PROCESS } from "./order-process";
import { fitsLine } from "./order-rules";
import { formatProductionNumber } from "./order-states";
import {
  areaOf,
  assignable,
  assigneesReachArea,
  dayOf,
  facilityOfOrder,
  idOf,
  inOrder,
  lockProductionOrder,
  readHeader,
  shareFacility,
  stop,
  writeAssignees,
  type ProductionOrderInput,
  type ProductionOrderResult,
} from "./orders";
import type { ProductionActor } from "./recipes";

type Tx = Parameters<Parameters<TenantDb["$transaction"]>[0]>[0];
type Client = ReturnType<typeof forOrganization>;

export const REWORK_MAX_PARTS = 20;
export const REWORK_SOURCES_PAGE_SIZE = 25;

export type ReworkSource = {
  key: string;
  productId: string;
  productName: string;
  sku: string;
  unitCode: string;
  bySerial: boolean;
  locationId: string;
  placeText: string;
  status: ReworkSourceStatus;
  statusLabel: string;
  lotId: string | null;
  lotCode: string | null;
  freeText: string;
};

export type ReworkSourcePage = {
  items: ReworkSource[];
  total: number;
  page: number;
  pageCount: number;
};

export const reworkSourceKey = (row: {
  productId: string;
  locationId: string;
  status: string;
  lotId: string | null;
}) => [row.productId, row.locationId, row.status, row.lotId ?? ""].join(".");

export function readReworkSourceKey(value: unknown) {
  const [productId = "", locationId = "", status = "", lotId = ""] = String(
    value ?? "",
  )
    .slice(0, 160)
    .split(".");
  if (!(REWORK_SOURCE_STATUSES as readonly string[]).includes(status)) {
    return null;
  }
  return {
    productId: idOf(productId),
    locationId: idOf(locationId),
    status: status as ReworkSourceStatus,
    lotId: lotId ? idOf(lotId) : null,
  };
}

async function sourceWhere(client: Client, userId: string) {
  const facility = await activeFacilityOf(client, userId);
  const scope = await locationScopeWhere(client, userId);
  return {
    status: { in: [...REWORK_SOURCE_STATUSES] },
    quantity: { gt: 0 },
    product: { status: "ACTIVE" as const },
    location: {
      facilityId: facility.id,
      archivedAt: null,
      isTransit: null,
      ...(isLimited(scope) ? scope : {}),
    },
  };
}

/**
 * What can be restored with a rework order: stock in repair, damaged or
 * rejected of the warehouse the person works in and inside their scope,
 * with what no document holds.
 */
export async function listReworkSources(
  actor: ProductionActor,
  filter: { q?: string; page?: number; key?: string } = {},
): Promise<ReworkSourcePage> {
  const { organizationId, userId } = actor;
  await assertModulePermission(
    organizationId,
    userId,
    "production.order.create",
  );
  const client = forOrganization(organizationId);
  const base = await sourceWhere(client, userId);
  const chosen = filter.key ? readReworkSourceKey(filter.key) : null;
  const words = String(filter.q ?? "")
    .trim()
    .slice(0, 100)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((word) => word.replace(/[\\%_]/g, (c) => `\\${c}`));
  const where = {
    ...base,
    ...(chosen
      ? {
          productId: chosen.productId,
          locationId: chosen.locationId,
          status: chosen.status,
          lotKey: chosen.lotId ?? "",
        }
      : {}),
    ...(words.length > 0
      ? {
          AND: words.map((word) => ({
            product: {
              OR: [
                { name: { contains: word } },
                { sku: { contains: word } },
                { barcode: { contains: word } },
              ],
            },
          })),
        }
      : {}),
  };
  if (filter.key && !chosen) {
    return { items: [], total: 0, page: 1, pageCount: 1 };
  }
  const total = await client.stockBalance.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / REWORK_SOURCES_PAGE_SIZE));
  const page = Math.min(
    Math.max(1, Math.trunc(Number(filter.page) || 1)),
    pageCount,
  );
  const rows = await client.stockBalance.findMany({
    where,
    orderBy: [{ productId: "asc" }, { id: "asc" }],
    skip: (page - 1) * REWORK_SOURCES_PAGE_SIZE,
    take: REWORK_SOURCES_PAGE_SIZE,
    select: {
      productId: true,
      locationId: true,
      status: true,
      lotId: true,
      quantity: true,
      product: {
        select: { name: true, sku: true, unitCode: true, tracking: true },
      },
      location: { select: { name: true, parent: LOCATION_PARENTS } },
      lot: { select: { code: true } },
    },
  });
  const items: ReworkSource[] = [];
  for (const row of rows) {
    const held = await heldStock(client, {
      productId: row.productId,
      locationId: row.locationId,
      status: row.status,
      lotId: row.lotId,
    });
    const free = dec(row.quantity.toString()).minus(held.quantity);
    items.push({
      key: reworkSourceKey(row),
      productId: row.productId,
      productName: row.product.name,
      sku: row.product.sku,
      unitCode: row.product.unitCode,
      bySerial: row.product.tracking === "SERIAL",
      locationId: row.locationId,
      placeText: locationPath(row.location),
      status: row.status as ReworkSourceStatus,
      statusLabel: STOCK_STATUS_LABELS[row.status],
      lotId: row.lotId,
      lotCode: row.lot?.code ?? null,
      freeText: formatStock(
        (free.isNegative() ? dec(0) : free).toString(),
        row.product.unitCode,
      ),
    });
  }
  return { items, total, page, pageCount };
}

export type ReworkOrderInput = ProductionOrderInput & {
  source: unknown;
  serials?: unknown;
  parts?: unknown;
};

type Part = { productId: string; quantity: Decimal; unitCode: string };

const partLine = /^(\S+)\s+(\S+)$/;

/**
 * The spare parts, one per line: «<clave o código de barras> <cantidad>».
 */
async function readParts(
  tx: Tx,
  input: unknown,
  restoredId: string,
): Promise<Part[]> {
  const rows = String(input ?? "")
    .slice(0, 4000)
    .split(/\r?\n/)
    .map((row) => row.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  if (rows.length > REWORK_MAX_PARTS) {
    return stop(
      "invalid",
      `Escribe como máximo ${REWORK_MAX_PARTS} repuestos.`,
      "parts",
    );
  }
  const parts: Part[] = [];
  for (const [index, row] of rows.entries()) {
    const match = partLine.exec(row);
    const where = `Renglón ${index + 1} de repuestos`;
    if (!match) {
      return stop(
        "invalid",
        `${where}: escribe la clave y la cantidad, por ejemplo «TOR-01 4».`,
        "parts",
      );
    }
    const code = match[1]!.slice(0, 64);
    const product = await tx.product.findFirst({
      where: { OR: [{ sku: code }, { barcode: code }] },
      select: {
        id: true,
        name: true,
        status: true,
        unitCode: true,
        quantityStep: true,
      },
    });
    if (!product) {
      return stop(
        "invalid",
        `${where}: no hay un producto con la clave ${code}.`,
        "parts",
      );
    }
    if (product.status !== "ACTIVE") {
      return stop(
        "invalid",
        `${where}: ${product.name} está archivado.`,
        "parts",
      );
    }
    if (product.id === restoredId) {
      return stop(
        "invalid",
        `${where}: lo que se restaura no es su propio repuesto.`,
        "parts",
      );
    }
    if (parts.some((part) => part.productId === product.id)) {
      return stop(
        "invalid",
        `${where}: ${product.name} ya está en la lista.`,
        "parts",
      );
    }
    const quantity = parseQuantity(
      {
        unitCode: product.unitCode,
        quantityStep: product.quantityStep.toString(),
      },
      match[2]!,
    );
    if (!quantity.ok) {
      return stop("invalid", `${where}: ${quantity.error}`, "parts");
    }
    if (!fitsLine(quantity.quantity)) {
      return stop(
        "invalid",
        `${where}: la cantidad es demasiado grande.`,
        "parts",
      );
    }
    parts.push({
      productId: product.id,
      quantity: quantity.quantity,
      unitCode: product.unitCode,
    });
  }
  return parts;
}

type CheckedSource = {
  productId: string;
  productName: string;
  unitCode: string;
  locationId: string;
  status: ReworkSourceStatus;
  lotId: string | null;
  quantity: Decimal;
  unitIds: string[];
};

/**
 * What is restored, checked against what is there today: a location of
 * the order's warehouse in reach, a state of repair, damaged or rejected,
 * its lot, its serials, and enough that no document holds.
 */
async function checkSource(
  tx: Tx,
  userId: string,
  facilityId: string,
  input: ReworkOrderInput,
  fixed?: { productId: string; productName: string },
): Promise<CheckedSource> {
  const key = readReworkSourceKey(input.source);
  if (!key) {
    return stop("invalid", "Elige qué se va a restaurar.", "source");
  }
  const product = await tx.product.findFirst({
    where: { id: key.productId },
    select: {
      id: true,
      name: true,
      status: true,
      unitCode: true,
      quantityStep: true,
      tracking: true,
    },
  });
  const place = await tx.location.findFirst({
    where: {
      id: key.locationId,
      facilityId,
      archivedAt: null,
      isTransit: null,
    },
    select: { id: true },
  });
  if (
    !product ||
    !place ||
    (await locationsOutOfScope(tx, userId, [place.id])).length > 0
  ) {
    return stop("invalid", "Elige qué se va a restaurar.", "source");
  }
  if (fixed && product.id !== fixed.productId) {
    return stop(
      "invalid",
      `Esta orden restaura ${fixed.productName}: para otro producto crea otra orden.`,
      "source",
    );
  }
  if (product.status !== "ACTIVE") {
    return stop(
      "invalid",
      `${product.name} está archivado: no se restaura.`,
      "source",
    );
  }
  if ((product.tracking === "LOT") !== (key.lotId !== null)) {
    return stop("invalid", "Elige qué se va a restaurar.", "source");
  }
  if (key.lotId) {
    const lot = await tx.lot.findFirst({
      where: { id: key.lotId, productId: product.id },
      select: { id: true },
    });
    if (!lot) return stop("invalid", "Elige qué se va a restaurar.", "source");
  }
  const parsed = parseQuantity(
    {
      unitCode: product.unitCode,
      quantityStep: product.quantityStep.toString(),
    },
    String(input.quantity ?? ""),
  );
  if (!parsed.ok) return stop("invalid", parsed.error, "quantity");
  if (!fitsLine(parsed.quantity)) {
    return stop("invalid", "La cantidad es demasiado grande.", "quantity");
  }
  const slot = {
    productId: product.id,
    locationId: place.id,
    status: key.status,
    lotId: key.lotId,
  };
  const balance = await tx.stockBalance.findFirst({
    where: {
      productId: product.id,
      locationId: place.id,
      status: key.status,
      lotKey: key.lotId ?? "",
    },
    select: { quantity: true },
  });
  const held = await heldStock(tx, slot);
  const free = dec(balance?.quantity.toString() ?? 0).minus(held.quantity);
  if (free.lessThan(parsed.quantity)) {
    return stop(
      "invalid",
      free.greaterThan(0)
        ? `Ahí solo hay ${formatStock(free.toString(), product.unitCode)} sin retener.`
        : "Ahí ya no hay nada sin retener.",
      "quantity",
    );
  }
  let unitIds: string[] = [];
  if (product.tracking === "SERIAL") {
    const list = parseSerialList(input.serials);
    if (!list.ok) return stop("invalid", list.error, "serials");
    const count = serialCountProblem(
      list.serials.length,
      parsed.quantity,
      "salen",
    );
    if (count) return stop("invalid", count, "serials");
    const units = await tx.serialUnit.findMany({
      where: {
        productId: product.id,
        serial: { in: list.serials },
        locationId: place.id,
        status: key.status,
      },
      select: { id: true, serial: true },
    });
    if (units.length !== list.serials.length) {
      return stop(
        "invalid",
        "Alguna de esas series no está ahí en ese estado. Revisa la etiqueta.",
        "serials",
      );
    }
    const taken = units.find((unit) => held.unitIds.has(unit.id));
    if (taken) {
      return stop(
        "invalid",
        `La serie ${taken.serial} ya es de ${held.firstText ?? "otro documento"}.`,
        "serials",
      );
    }
    unitIds = units.map((unit) => unit.id);
  } else if (String(input.serials ?? "").trim() !== "") {
    return stop("invalid", `${product.name} no lleva series.`, "serials");
  }
  return {
    productId: product.id,
    productName: product.name,
    unitCode: product.unitCode,
    locationId: place.id,
    status: key.status,
    lotId: key.lotId,
    quantity: parsed.quantity,
    unitIds,
  };
}

async function writeReworkLines(
  tx: Tx,
  organizationId: string,
  orderId: string,
  source: CheckedSource,
  parts: Part[],
): Promise<void> {
  const current = await tx.productionOrderLine.findMany({
    where: { orderId },
    select: { id: true },
  });
  if (current.length > 0) {
    await tx.productionOrderLineUnit.deleteMany({
      where: { orderLineId: { in: current.map((line) => line.id) } },
    });
  }
  await tx.productionOrderLine.deleteMany({ where: { orderId } });
  await tx.productionOrderOutput.deleteMany({ where: { orderId } });
  const sourceLineId = newId();
  await tx.productionOrderLine.createMany({
    data: [
      {
        id: sourceLineId,
        organizationId,
        orderId,
        lineNumber: 1,
        productId: source.productId,
        quantity: source.quantity.toString(),
        unitCode: source.unitCode,
        recipeQuantity: source.quantity.toString(),
        sourceStatus: source.status,
        sourceLocationId: source.locationId,
        sourceLotId: source.lotId,
      },
      ...parts.map((part, index) => ({
        id: newId(),
        organizationId,
        orderId,
        lineNumber: index + 2,
        productId: part.productId,
        quantity: part.quantity.toString(),
        unitCode: part.unitCode,
        recipeQuantity: part.quantity.toString(),
      })),
    ],
  });
  if (source.unitIds.length > 0) {
    await tx.productionOrderLineUnit.createMany({
      data: source.unitIds.map((serialUnitId) => ({
        id: newId(),
        organizationId,
        orderLineId: sourceLineId,
        serialUnitId,
      })),
    });
  }
  await tx.productionOrderOutput.create({
    data: {
      id: newId(),
      organizationId,
      orderId,
      lineNumber: 1,
      productId: source.productId,
      quantity: source.quantity.toString(),
      unitCode: source.unitCode,
      costShare: "100",
    },
  });
}

async function readInput(actor: ProductionActor, input: ReworkOrderInput) {
  const header = readHeader({
    ...input,
    quantity: String(input.quantity ?? "") || "0",
  });
  if (!header.ok) {
    return {
      ok: false as const,
      result: {
        ok: false,
        reason: "invalid",
        fieldErrors: header.fieldErrors,
      } satisfies ProductionOrderResult,
    };
  }
  const people = await assignable(
    actor.organizationId,
    header.data.assigneeIds,
  );
  if (!people.ok) {
    return {
      ok: false as const,
      result: {
        ok: false,
        reason: "invalid",
        fieldErrors: { assigneeIds: people.message },
      } satisfies ProductionOrderResult,
    };
  }
  return { ok: true as const, header: header.data };
}

/**
 * «Nueva orden de reproceso» (WMS-29B, ADR 0107): a draft in the warehouse
 * the person works in that restores stock in repair, damaged or rejected,
 * with its spare parts. It sets nothing aside nor holds anything.
 */
export async function createReworkOrder(
  actor: ProductionActor,
  input: ReworkOrderInput,
): Promise<ProductionOrderResult> {
  const { organizationId, userId } = actor;
  await assertModulePermission(
    organizationId,
    userId,
    "production.order.create",
  );
  const read = await readInput(actor, input);
  if (!read.ok) return read.result;
  const data = read.header;
  const facility = await activeFacilityOf(
    forOrganization(organizationId),
    userId,
  );
  return inOrder(organizationId, async (tx) => {
    await shareFacility(tx, facility.id);
    const area = await areaOf(tx, userId, facility.id, data.areaLocationId);
    await assigneesReachArea(tx, data.assigneeIds, area.id);
    const source = await checkSource(tx, userId, facility.id, input);
    const parts = await readParts(tx, input.parts, source.productId);
    const last = await tx.productionOrder.findFirst({
      orderBy: { number: "desc" },
      select: { number: true },
    });
    const id = newId();
    const number = (last?.number ?? 0) + 1;
    await tx.productionOrder.create({
      data: {
        id,
        organizationId,
        number,
        kind: "REWORK",
        facilityId: facility.id,
        areaLocationId: area.id,
        productId: source.productId,
        recipeVersionId: null,
        quantity: source.quantity.toString(),
        unitCode: source.unitCode,
        dueOn: dayOf(data.dueOn),
        priority: data.priority,
        note: data.note,
        createdByUserId: userId,
      },
    });
    await writeReworkLines(tx, organizationId, id, source, parts);
    await writeAssignees(tx, actor, id, data.assigneeIds);
    await startProcess(tx, PRODUCTION_ORDER_PROCESS, actor, {
      documentId: id,
      facilityId: facility.id,
      locationId: area.id,
      label: formatProductionNumber(number),
      milestone: "DRAFT",
    });
    const quantityText = formatStock(
      source.quantity.toString(),
      source.unitCode,
    );
    await recordAuditEvent(tx, {
      organizationId,
      actorUserId: userId,
      action: "production.order_created",
      target: { type: "production_order", id },
      metadata: {
        orden: formatProductionNumber(number),
        producto: source.productName,
        cantidad: quantityText,
        reproceso: STOCK_STATUS_LABELS[source.status],
        repuestos: parts.length,
      },
    });
    return {
      ok: true,
      orderId: id,
      summary: `Se creó la orden de reproceso ${formatProductionNumber(number)}: ${quantityText} de ${source.productName}.`,
    };
  });
}

/**
 * Saves a rework draft entirely again: what is restored (the same
 * product), its spare parts, the area, the day, the priority, the notes
 * and the people.
 */
export async function updateReworkOrder(
  actor: ProductionActor,
  orderId: string,
  input: ReworkOrderInput,
): Promise<ProductionOrderResult> {
  const { organizationId, userId } = actor;
  await assertModulePermission(
    organizationId,
    userId,
    "production.order.create",
  );
  const read = await readInput(actor, input);
  if (!read.ok) return read.result;
  const data = read.header;
  const facilityId = await facilityOfOrder(organizationId, orderId);
  return inOrder(organizationId, async (tx) => {
    await shareFacility(tx, facilityId);
    const order = await lockProductionOrder(tx, orderId, userId);
    if (order.kind !== "REWORK") {
      return stop("not_allowed", "Esta orden no es de reproceso.");
    }
    if (order.status !== "DRAFT") {
      return stop("not_allowed", "Solo un borrador cambia.");
    }
    const area = await areaOf(
      tx,
      userId,
      order.facilityId,
      data.areaLocationId,
    );
    await assigneesReachArea(tx, data.assigneeIds, area.id);
    const source = await checkSource(tx, userId, order.facilityId, input, {
      productId: order.productId,
      productName: order.product.name,
    });
    const parts = await readParts(tx, input.parts, source.productId);
    await tx.productionOrder.update({
      where: { id: order.id },
      data: {
        areaLocationId: area.id,
        quantity: source.quantity.toString(),
        unitCode: source.unitCode,
        dueOn: dayOf(data.dueOn),
        priority: data.priority,
        note: data.note,
      },
    });
    await writeReworkLines(tx, organizationId, order.id, source, parts);
    await writeAssignees(tx, actor, order.id, data.assigneeIds);
    if (area.id !== order.areaLocationId) {
      await setProcessPlace(tx, PRODUCTION_ORDER_PROCESS, order.id, {
        facilityId: order.facilityId,
        locationId: area.id,
      });
    }
    await recordAuditEvent(tx, {
      organizationId,
      actorUserId: userId,
      action: "production.order_changed",
      target: { type: "production_order", id: order.id },
      metadata: {
        orden: formatProductionNumber(order.number),
        cantidad: formatStock(source.quantity.toString(), source.unitCode),
        repuestos: parts.length,
      },
    });
    return {
      ok: true,
      orderId: order.id,
      summary: `Se guardó la orden de reproceso ${formatProductionNumber(order.number)}.`,
    };
  });
}

export type ReworkDraft = {
  orderId: string;
  numberText: string;
  source: ReworkSource | null;
  values: {
    source: string;
    quantity: string;
    serials: string;
    parts: string;
    areaLocationId: string;
    dueOn: string;
    priority: string;
    note: string;
    assigneeIds: string[];
  };
};

/** A rework draft as its form shows it; null when it is not one for them. */
export async function getReworkDraft(
  actor: ProductionActor,
  orderId: string,
): Promise<ReworkDraft | null> {
  const { organizationId, userId } = actor;
  await assertModulePermission(
    organizationId,
    userId,
    "production.order.create",
  );
  const client = forOrganization(organizationId);
  const row = await client.productionOrder.findFirst({
    where: { id: idOf(orderId), kind: "REWORK", status: "DRAFT" },
    select: {
      id: true,
      number: true,
      quantity: true,
      areaLocationId: true,
      dueOn: true,
      priority: true,
      note: true,
      assignees: { select: { userId: true } },
      lines: {
        orderBy: { lineNumber: "asc" },
        select: {
          productId: true,
          quantity: true,
          sourceStatus: true,
          sourceLocationId: true,
          sourceLotId: true,
          product: { select: { sku: true } },
          units: { select: { serialUnit: { select: { serial: true } } } },
        },
      },
    },
  });
  if (!row) return null;
  if (
    (await locationsOutOfScope(client, userId, [row.areaLocationId])).length > 0
  ) {
    return null;
  }
  const restored = row.lines.find((line) => line.sourceStatus !== null);
  const key = restored
    ? reworkSourceKey({
        productId: restored.productId,
        locationId: restored.sourceLocationId!,
        status: restored.sourceStatus!,
        lotId: restored.sourceLotId,
      })
    : "";
  const source = key
    ? ((await listReworkSources(actor, { key })).items[0] ?? null)
    : null;
  return {
    orderId: row.id,
    numberText: formatProductionNumber(row.number),
    source,
    values: {
      source: source ? key : "",
      quantity: dec(row.quantity.toString()).toString(),
      serials:
        restored?.units.map((unit) => unit.serialUnit.serial).join("\n") ?? "",
      parts: row.lines
        .filter((line) => line.sourceStatus === null)
        .map(
          (line) =>
            `${line.product.sku} ${dec(line.quantity.toString()).toString()}`,
        )
        .join("\n"),
      areaLocationId: row.areaLocationId,
      dueOn: row.dueOn ? row.dueOn.toISOString().slice(0, 10) : "",
      priority: row.priority,
      note: row.note ?? "",
      assigneeIds: row.assignees.map((person) => person.userId),
    },
  };
}
