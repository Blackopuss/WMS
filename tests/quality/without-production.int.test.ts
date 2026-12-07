import { afterAll, afterEach, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import {
  changeStockStatus,
  receiveCustomerReturn,
  reconcileStock,
  registerEntry,
} from "@/modules/inventory";
import { createDefect, startPlanDraft } from "@/modules/quality";
import { invalidateEntitlements } from "@/platform/entitlements";
import { getDefaultLocation } from "@/platform/locations";
import { db } from "@/server";

import {
  decideInspection,
  getInspectionStart,
  startInspection,
} from "../setup/quality";
import { company, member, product } from "./company";

const key = () => newId();

afterEach(() => invalidateEntitlements());
afterAll(() => db.$disconnect());

describe("Calidad with Inventario and without Producción (MOD-C1, ADR 0110)", () => {
  it("configures plans and defects and verifies what was returned, «otro» and quarantine; nothing produced is offered", async () => {
    const owner = await company(["inventory", "quality"]);
    const inspector = await member(owner.organizationId, "quality_inspector");
    const item = await product(owner);
    expect(await createDefect(owner, { name: "Golpe" })).toMatchObject({
      ok: true,
    });
    expect(await startPlanDraft(owner, item)).toMatchObject({ ok: true });

    const general = (await getDefaultLocation(owner))!.id;
    const entered = await registerEntry(owner, {
      productId: item,
      locationId: general,
      quantity: "20",
      acceptRepeat: true,
    });
    if (!entered.ok) throw new Error(JSON.stringify(entered));

    const returned = await receiveCustomerReturn(owner, {
      returnedBy: "Cliente",
      reason: "No lo quiso",
      idempotencyKey: key(),
      locationId: general,
      lines: [{ productId: item, quantity: "4" }],
    });
    if (!returned.ok) throw new Error(JSON.stringify(returned));
    const returnLine = await db.customerReturnLine.findFirstOrThrow({
      where: { returnId: returned.returnId },
    });
    const offered = await getInspectionStart(inspector, {
      productId: item,
      locationId: general,
    });
    expect(offered?.origins.map((each) => each.origin)).not.toContain(
      "PRODUCTION",
    );
    expect(offered?.origins.map((each) => each.origin)).toContain(
      "CUSTOMER_RETURN",
    );
    const fromReturn = await startInspection(inspector, {
      productId: item,
      locationId: general,
      origin: "CUSTOMER_RETURN",
      lineId: returnLine.id,
      idempotencyKey: key(),
    });
    if (!fromReturn.ok) throw new Error(JSON.stringify(fromReturn));
    expect(
      await decideInspection(inspector, {
        inspectionId: fromReturn.inspectionId,
        idempotencyKey: key(),
        outcomes: [{ status: "AVAILABLE", quantity: "4" }],
      }),
    ).toMatchObject({ ok: true });

    const toInspect = await changeStockStatus(owner, {
      productId: item,
      locationId: general,
      from: "AVAILABLE",
      to: "INSPECTION",
      quantity: "3",
      reason: "Revisar",
      idempotencyKey: key(),
    });
    if (!toInspect.ok) throw new Error(JSON.stringify(toInspect));
    const other = await startInspection(inspector, {
      productId: item,
      locationId: general,
      origin: "OTHER",
      quantity: "3",
      idempotencyKey: key(),
    });
    if (!other.ok) throw new Error(JSON.stringify(other));
    expect(
      await decideInspection(inspector, {
        inspectionId: other.inspectionId,
        idempotencyKey: key(),
        outcomes: [{ status: "AVAILABLE", quantity: "3" }],
      }),
    ).toMatchObject({ ok: true });

    const toQuarantine = await changeStockStatus(owner, {
      productId: item,
      locationId: general,
      from: "AVAILABLE",
      to: "QUARANTINE",
      quantity: "2",
      reason: "Revisar",
      idempotencyKey: key(),
    });
    if (!toQuarantine.ok) throw new Error(JSON.stringify(toQuarantine));
    const quarantine = await startInspection(inspector, {
      productId: item,
      locationId: general,
      status: "QUARANTINE",
      origin: "OTHER",
      quantity: "2",
      idempotencyKey: key(),
    });
    if (!quarantine.ok) throw new Error(JSON.stringify(quarantine));
    expect(
      await decideInspection(inspector, {
        inspectionId: quarantine.inspectionId,
        idempotencyKey: key(),
        outcomes: [{ status: "AVAILABLE", quantity: "2" }],
      }),
    ).toMatchObject({ ok: true });

    expect(
      await db.productionReport.count({
        where: { organizationId: owner.organizationId },
      }),
    ).toBe(0);
    expect(
      await db.qualityInspection.count({
        where: { organizationId: owner.organizationId, state: "DECIDED" },
      }),
    ).toBe(3);
    expect(await reconcileStock(owner.organizationId)).toEqual([]);
  });
});
