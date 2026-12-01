import { describe, expect, it } from "vitest";
import {
  ALL_STAFF_PERMISSIONS,
  CRITICAL_STAFF_PERMISSIONS,
  STAFF_PERMISSIONS,
  STAFF_ROLES,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_PERMISSIONS,
  isCriticalStaffPermission,
  staffRoleCan,
} from "./permissions";
describe("staff permission matrix", () => {
  it("lives in its own namespace", () => {
    for (const permission of ALL_STAFF_PERMISSIONS) {
      expect(permission.startsWith("console.")).toBe(true);
    }
  });
  it("every role has a label and only known permissions", () => {
    for (const role of STAFF_ROLES) {
      expect(STAFF_ROLE_LABELS[role]).toBeTruthy();
      for (const permission of STAFF_ROLE_PERMISSIONS[role]) {
        expect(Object.hasOwn(STAFF_PERMISSIONS, permission)).toBe(true);
      }
    }
  });
  it("ADMIN may do everything", () => {
    for (const permission of ALL_STAFF_PERMISSIONS) {
      expect(staffRoleCan("ADMIN", permission)).toBe(true);
    }
  });
  it("VIEWER gets only what is listed: reading, never writing", () => {
    expect([...STAFF_ROLE_PERMISSIONS.VIEWER].sort()).toEqual(
      [
        "console.company.read",
        "console.dashboard.read",
        "console.health.read",
        "console.kb.read",
      ].sort(),
    );
    for (const permission of STAFF_ROLE_PERMISSIONS.VIEWER) {
      expect(permission.endsWith(".read")).toBe(true);
    }
  });
  it("SUPPORT never touches money, plans, contacts, staff or the log", () => {
    for (const permission of [
      "console.plan.manage",
      "console.payment.read",
      "console.payment.record",
      "console.payment.reverse",
      "console.company.contact.read",
      "console.audit.read",
      "console.staff.read",
      "console.demo.create",
    ] as const) {
      expect(staffRoleCan("SUPPORT", permission)).toBe(false);
    }
    expect(staffRoleCan("SUPPORT", "console.support.enter")).toBe(true);
    expect(staffRoleCan("SUPPORT", "console.company.export")).toBe(false);
    expect(staffRoleCan("SUPPORT", "console.company.config.read")).toBe(true);
  });
  it("BILLING never enters a company nor reads the health or the log", () => {
    expect(staffRoleCan("BILLING", "console.support.enter")).toBe(false);
    expect(staffRoleCan("BILLING", "console.health.read")).toBe(false);
    expect(staffRoleCan("BILLING", "console.audit.read")).toBe(false);
    expect(staffRoleCan("BILLING", "console.staff.read")).toBe(false);
    expect(staffRoleCan("BILLING", "console.payment.reverse")).toBe(true);
    expect(staffRoleCan("BILLING", "console.company.config.read")).toBe(false);
  });
  it("only ADMIN reads the platform log and the staff", () => {
    for (const role of STAFF_ROLES) {
      expect(staffRoleCan(role, "console.audit.read")).toBe(role === "ADMIN");
      expect(staffRoleCan(role, "console.staff.read")).toBe(role === "ADMIN");
    }
  });
  it("all the staff reads the knowledge base; only ADMIN and SUPPORT write it", () => {
    for (const role of STAFF_ROLES) {
      expect(staffRoleCan(role, "console.kb.read")).toBe(true);
      expect(staffRoleCan(role, "console.kb.manage")).toBe(
        role === "ADMIN" || role === "SUPPORT",
      );
    }
    expect(isCriticalStaffPermission("console.kb.manage")).toBe(false);
  });
  it("only ADMIN and SUPPORT read and attend support tickets", () => {
    for (const role of STAFF_ROLES) {
      const attends = role === "ADMIN" || role === "SUPPORT";
      expect(staffRoleCan(role, "console.ticket.read")).toBe(attends);
      expect(staffRoleCan(role, "console.ticket.manage")).toBe(attends);
    }
    expect(isCriticalStaffPermission("console.ticket.manage")).toBe(false);
  });
  it("ADMIN, SUPPORT and BILLING read SLA; only ADMIN and BILLING manage it", () => {
    for (const role of STAFF_ROLES) {
      expect(staffRoleCan(role, "console.sla.read")).toBe(role !== "VIEWER");
      expect(staffRoleCan(role, "console.sla.manage")).toBe(
        role === "ADMIN" || role === "BILLING",
      );
    }
    expect(isCriticalStaffPermission("console.sla.manage")).toBe(true);
    expect(isCriticalStaffPermission("console.sla.read")).toBe(false);
  });
  it("denies by default anything unknown", () => {
    expect(staffRoleCan("OWNER", "console.dashboard.read")).toBe(false);
    expect(staffRoleCan("ADMIN", "console.nothing")).toBe(false);
    expect(staffRoleCan("ADMIN", "inventory.product.read")).toBe(false);
    expect(staffRoleCan(null, "console.dashboard.read")).toBe(false);
    expect(staffRoleCan("admin", "console.dashboard.read")).toBe(false);
  });
  it("the critical operations are the ones that move plans, money and service commitments", () => {
    expect([...CRITICAL_STAFF_PERMISSIONS].sort()).toEqual(
      [
        "console.demo.create",
        "console.payment.record",
        "console.payment.reverse",
        "console.plan.manage",
        "console.sla.manage",
      ].sort(),
    );
    expect(isCriticalStaffPermission("console.company.read")).toBe(false);
  });
});
