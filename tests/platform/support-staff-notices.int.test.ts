import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import { memoryOutboxFor } from "@/platform/email";
import {
  assignTicket,
  countTicketsAwaitingStaff,
  createSupportTicket,
  getStaffNoticeEmail,
  listStaffTicketAlerts,
  purgeSupportStaffNotices,
  replyAsStaff,
  replyToSupportTicket,
  runSupportStaffNoticeRound,
  setStaffNoticeEmail,
  type SupportActor,
} from "@/platform/support";
import { measureTickets } from "@/platform/support/sla";
import { STAFF_EMAILS_PER_ROUND } from "@/platform/support/staff-notices";
import { db } from "@/server";

import { company, member, newUser } from "../setup/production";

afterAll(async () => {
  await db.$disconnect();
});

type StaffRole = "ADMIN" | "SUPPORT" | "BILLING" | "VIEWER";

async function staffMember(role: StaffRole, email = false) {
  const userId = await newUser(`Personal ${role}`);
  await db.platformStaff.create({ data: { userId, role } });
  if (email) {
    await db.staffNoticePreference.create({ data: { userId, email: true } });
  }
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true },
  });
  return { userId, address: user.email };
}

async function admin(owner: SupportActor) {
  return member(owner.organizationId, ["administrator"]);
}

async function openTicket(actor: SupportActor, priority = "P2") {
  const result = await createSupportTicket(actor, {
    subject: "Asunto privado de la empresa",
    category: "INVENTORY",
    priority,
    body: "Detalle privado que nunca sale en un correo.",
  });
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result;
}

async function quiet() {
  await db.supportTicket.updateMany({
    where: { status: { not: "CLOSED" } },
    data: { status: "CLOSED", closedAt: new Date() },
  });
  await db.staffNoticePreference.updateMany({ data: { email: false } });
  await db.supportStaffEmail.updateMany({
    where: { status: "QUEUED" },
    data: { status: "SKIPPED", reason: "Prueba" },
  });
}

async function noticesOf(ticketId: string) {
  return db.supportStaffNotice.findMany({
    where: { ticketId },
    orderBy: { eventKey: "asc" },
    select: {
      kind: true,
      eventKey: true,
      emails: { select: { staffUserId: true, status: true, reason: true } },
    },
  });
}

beforeEach(async () => {
  await quiet();
});

describe("what waits for the staff in the console", () => {
  it("new tickets and company replies show for ADMIN and SUPPORT, never for BILLING or VIEWER", async () => {
    const owner = (await company(["inventory"])).owner;
    const reporter = await admin(owner);
    const support = await staffMember("SUPPORT");
    const adminStaff = await staffMember("ADMIN");
    const billing = await staffMember("BILLING");
    const viewer = await staffMember("VIEWER");
    const ticket = await openTicket(reporter);

    const seen = await listStaffTicketAlerts(support.userId);
    expect(seen?.rows.map((row) => [row.ticketId, row.reason])).toContainEqual([
      ticket.ticketId,
      "new",
    ]);
    expect(await countTicketsAwaitingStaff(support.userId)).toBe(1);
    expect(await countTicketsAwaitingStaff(adminStaff.userId)).toBe(1);
    expect(await listStaffTicketAlerts(billing.userId)).toBeNull();
    expect(await listStaffTicketAlerts(viewer.userId)).toBeNull();
    expect(await countTicketsAwaitingStaff(billing.userId)).toBeNull();
    expect(await countTicketsAwaitingStaff(viewer.userId)).toBeNull();

    expect(
      await replyAsStaff(support.userId, ticket.ticketId, {
        body: "Ya lo revisamos.",
        internal: false,
      }),
    ).toEqual({ ok: true });
    expect(await countTicketsAwaitingStaff(support.userId)).toBe(0);

    expect(
      await replyAsStaff(support.userId, ticket.ticketId, {
        body: "Nota interna",
        internal: true,
      }),
    ).toEqual({ ok: true });
    await replyToSupportTicket(reporter, ticket.ticketId, {
      body: "Sigue fallando.",
    });
    const after = await listStaffTicketAlerts(support.userId);
    expect(
      after?.rows.find((row) => row.ticketId === ticket.ticketId)?.reason,
    ).toBe("reply");
    expect(await countTicketsAwaitingStaff(support.userId)).toBe(1);

    expect(
      await assignTicket(adminStaff.userId, ticket.ticketId, adminStaff.userId),
    ).toEqual({ ok: true });
    expect(await countTicketsAwaitingStaff(support.userId)).toBe(0);
    expect(await countTicketsAwaitingStaff(adminStaff.userId)).toBe(1);
    expect(
      (await listStaffTicketAlerts(adminStaff.userId))?.rows[0],
    ).toMatchObject({ ticketId: ticket.ticketId, assignedToViewer: true });
  });
});

describe("email preference of the staff", () => {
  it("is off by default, changes only for whoever sees tickets and leaves a platform event", async () => {
    const support = await staffMember("SUPPORT");
    const billing = await staffMember("BILLING");
    const viewer = await staffMember("VIEWER");
    expect(await getStaffNoticeEmail(support.userId)).toBe(false);
    expect(await setStaffNoticeEmail(support.userId, true)).toEqual({
      ok: true,
    });
    expect(await setStaffNoticeEmail(support.userId, true)).toEqual({
      ok: true,
      repeated: true,
    });
    expect(await getStaffNoticeEmail(support.userId)).toBe(true);
    const events = await db.platformAuditEvent.findMany({
      where: {
        actorUserId: support.userId,
        action: "console.notice_preference_changed",
      },
    });
    expect(events).toHaveLength(1);

    for (const person of [billing, viewer]) {
      expect(await setStaffNoticeEmail(person.userId, true)).toMatchObject({
        ok: false,
      });
      expect(await getStaffNoticeEmail(person.userId)).toBeNull();
      expect(
        await db.staffNoticePreference.count({
          where: { userId: person.userId },
        }),
      ).toBe(0);
      expect(
        await db.platformAuditEvent.count({
          where: {
            actorUserId: person.userId,
            action: "console.permission_denied",
            outcome: "DENIED",
          },
        }),
      ).toBe(1);
    }

    const outsider = await newUser("No es personal");
    expect(await setStaffNoticeEmail(outsider, true)).toMatchObject({
      ok: false,
    });
  });
});

describe("the round that mails the staff", () => {
  it("does nothing when nobody turned the email on", async () => {
    const owner = (await company(["inventory"])).owner;
    const ticket = await openTicket(await admin(owner));
    await staffMember("SUPPORT");
    const result = await runSupportStaffNoticeRound();
    expect(result.notices).toBe(0);
    expect(await noticesOf(ticket.ticketId)).toEqual([]);
  });

  it("mails a new ticket once to ADMIN and SUPPORT with the email on, never to BILLING or VIEWER, with no content of the ticket", async () => {
    const owner = (await company(["inventory"])).owner;
    const reporter = await admin(owner);
    const support = await staffMember("SUPPORT", true);
    const adminStaff = await staffMember("ADMIN", true);
    const quietOne = await staffMember("SUPPORT");
    const billing = await staffMember("BILLING", true);
    const viewer = await staffMember("VIEWER", true);
    const ticket = await openTicket(reporter, "P3");

    await runSupportStaffNoticeRound();
    const notices = await noticesOf(ticket.ticketId);
    expect(notices.filter((n) => n.kind === "NEW")).toHaveLength(1);
    const recipients = notices
      .find((n) => n.kind === "NEW")!
      .emails.map((email) => email.staffUserId)
      .sort();
    expect(recipients).toEqual([support.userId, adminStaff.userId].sort());

    const mails = memoryOutboxFor(support.address);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toContain(ticket.numberText);
    expect(mails[0]!.subject).toContain("P3");
    expect(mails[0]!.text).toContain(`/interno/soporte/${ticket.ticketId}`);
    expect(mails[0]!.text).not.toContain("Asunto privado");
    expect(mails[0]!.text).not.toContain("Detalle privado");
    const companyName = (
      await db.organization.findUniqueOrThrow({
        where: { id: owner.organizationId },
      })
    ).name;
    expect(mails[0]!.text).not.toContain(companyName);
    expect(memoryOutboxFor(adminStaff.address)).toHaveLength(1);
    for (const person of [quietOne, billing, viewer]) {
      expect(memoryOutboxFor(person.address)).toHaveLength(0);
    }

    await runSupportStaffNoticeRound();
    expect(await noticesOf(ticket.ticketId)).toHaveLength(notices.length);
    expect(memoryOutboxFor(support.address)).toHaveLength(1);
  });

  it("a company reply mails only the person in charge when the ticket is assigned", async () => {
    const owner = (await company(["inventory"])).owner;
    const reporter = await admin(owner);
    const inCharge = await staffMember("SUPPORT", true);
    const other = await staffMember("ADMIN", true);
    const ticket = await openTicket(reporter);
    await replyAsStaff(inCharge.userId, ticket.ticketId, {
      body: "Hola",
      internal: false,
    });
    await assignTicket(inCharge.userId, ticket.ticketId, inCharge.userId);
    await replyToSupportTicket(reporter, ticket.ticketId, { body: "Gracias" });

    await runSupportStaffNoticeRound();
    const replies = (await noticesOf(ticket.ticketId)).filter(
      (n) => n.kind === "CLIENT_REPLY",
    );
    expect(replies).toHaveLength(1);
    expect(replies[0]!.emails.map((e) => e.staffUserId)).toEqual([
      inCharge.userId,
    ]);
    expect(
      memoryOutboxFor(inCharge.address).filter((m) =>
        m.subject.includes("respondió"),
      ),
    ).toHaveLength(1);
    expect(
      memoryOutboxFor(other.address).filter((m) =>
        m.subject.includes("respondió"),
      ),
    ).toHaveLength(0);

    await replyToSupportTicket(reporter, ticket.ticketId, {
      body: "¿Hay algo?",
    });
    await runSupportStaffNoticeRound();
    expect(
      (await noticesOf(ticket.ticketId)).filter(
        (n) => n.kind === "CLIENT_REPLY",
      ),
    ).toHaveLength(2);
  });

  it("mails «por vencer» and «vencido» once each, measured with the SLA of sla.ts", async () => {
    const owner = (await company(["inventory"])).owner;
    const support = await staffMember("SUPPORT", true);
    const ticket = await openTicket(await admin(owner), "P1");
    const row = await db.supportTicket.findUniqueOrThrow({
      where: { id: ticket.ticketId },
    });
    const measured = await measureTickets([row]);
    const view = measured.get(ticket.ticketId)!;
    if (!view || view.unavailable) throw new Error("no SLA");
    const due = view.firstResponse.dueAt!;

    const atRisk = new Date(due.getTime() - 5 * 60_000);
    await runSupportStaffNoticeRound(atRisk);
    await runSupportStaffNoticeRound(atRisk);
    let keys = (await noticesOf(ticket.ticketId)).map((n) => n.eventKey);
    expect(keys.filter((key) => key === "sla:first:at_risk")).toHaveLength(1);
    expect(keys).not.toContain("sla:first:breached");

    const late = new Date(due.getTime() + 60_000);
    await runSupportStaffNoticeRound(late);
    await runSupportStaffNoticeRound(late);
    keys = (await noticesOf(ticket.ticketId)).map((n) => n.eventKey);
    expect(keys.filter((key) => key === "sla:first:breached")).toHaveLength(1);
    const subjects = memoryOutboxFor(support.address).map((m) => m.subject);
    expect(subjects.filter((s) => s.includes("por vencer"))).toHaveLength(1);
    expect(subjects.filter((s) => s.includes("vencido"))).toHaveLength(1);

    await replyAsStaff(support.userId, ticket.ticketId, {
      body: "Atendido",
      internal: false,
    });
    expect(await countTicketsAwaitingStaff(support.userId)).toBe(0);
  });

  it("two rounds at once create each notice and send each mail once", async () => {
    const owner = (await company(["inventory"])).owner;
    const reporter = await admin(owner);
    const people = await Promise.all([
      staffMember("SUPPORT", true),
      staffMember("ADMIN", true),
    ]);
    const tickets = [await openTicket(reporter), await openTicket(reporter)];
    await Promise.all([
      runSupportStaffNoticeRound(),
      runSupportStaffNoticeRound(),
      runSupportStaffNoticeRound(),
    ]);
    for (const ticket of tickets) {
      const news = (await noticesOf(ticket.ticketId)).filter(
        (n) => n.kind === "NEW",
      );
      expect(news).toHaveLength(1);
      expect(news[0]!.emails.every((e) => e.status === "SENT")).toBe(true);
    }
    for (const person of people) {
      expect(memoryOutboxFor(person.address)).toHaveLength(2);
    }
  });

  it("sends at most its cap of mails per round and the rest in the next", async () => {
    const owner = (await company(["inventory"])).owner;
    const ticket = await openTicket(await admin(owner));
    const people = [];
    for (let i = 0; i <= STAFF_EMAILS_PER_ROUND; i += 1) {
      people.push(await staffMember("SUPPORT", true));
    }
    const first = await runSupportStaffNoticeRound();
    expect(first.sent).toBe(STAFF_EMAILS_PER_ROUND);
    const second = await runSupportStaffNoticeRound();
    expect(second.sent).toBe(1);
    expect(second.notices).toBe(0);
    const emails = (await noticesOf(ticket.ticketId))[0]!.emails;
    expect(emails).toHaveLength(STAFF_EMAILS_PER_ROUND + 1);
    expect(emails.every((e) => e.status === "SENT")).toBe(true);
  });

  it("nothing goes to accounts that stopped being staff, lost the role or turned the email off", async () => {
    const owner = (await company(["inventory"])).owner;
    const ticket = await openTicket(await admin(owner));
    const gone = await staffMember("SUPPORT", true);
    const moved = await staffMember("SUPPORT", true);
    const off = await staffMember("SUPPORT", true);
    const stays = await staffMember("ADMIN", true);
    const noticeId = newId();
    await db.supportStaffNotice.create({
      data: {
        id: noticeId,
        organizationId: owner.organizationId,
        ticketId: ticket.ticketId,
        kind: "NEW",
        eventKey: "new",
      },
    });
    await db.supportStaffEmail.createMany({
      data: [gone, moved, off, stays].map((person) => ({
        id: newId(),
        organizationId: owner.organizationId,
        noticeId,
        staffUserId: person.userId,
        nextAttemptAt: new Date(),
      })),
    });
    await db.platformStaff.update({
      where: { userId: gone.userId },
      data: { disabledAt: new Date() },
    });
    await db.platformStaff.update({
      where: { userId: moved.userId },
      data: { role: "BILLING" },
    });
    await db.staffNoticePreference.update({
      where: { userId: off.userId },
      data: { email: false },
    });

    await runSupportStaffNoticeRound();
    const emails = await db.supportStaffEmail.findMany({
      where: { noticeId },
      select: { staffUserId: true, status: true },
    });
    const status = new Map(emails.map((e) => [e.staffUserId, e.status]));
    expect(status.get(gone.userId)).toBe("SKIPPED");
    expect(status.get(moved.userId)).toBe("SKIPPED");
    expect(status.get(off.userId)).toBe("SKIPPED");
    expect(status.get(stays.userId)).toBe("SENT");
    for (const person of [gone, moved, off]) {
      expect(memoryOutboxFor(person.address)).toHaveLength(0);
    }
    expect(memoryOutboxFor(stays.address)).toHaveLength(1);
    expect(await noticesOf(ticket.ticketId)).toHaveLength(1);

    const later = await openTicket(await admin(owner));
    await runSupportStaffNoticeRound();
    const fresh = (await noticesOf(later.ticketId))[0]!;
    expect(fresh.emails.map((e) => e.staffUserId)).toEqual([stays.userId]);
  });

  it("a closed ticket is not mailed and old notices are purged", async () => {
    const owner = (await company(["inventory"])).owner;
    const reporter = await admin(owner);
    const support = await staffMember("SUPPORT", true);
    const ticket = await openTicket(reporter);
    const noticeId = newId();
    await db.supportStaffNotice.create({
      data: {
        id: noticeId,
        organizationId: owner.organizationId,
        ticketId: ticket.ticketId,
        kind: "NEW",
        eventKey: "new",
      },
    });
    await db.supportStaffEmail.create({
      data: {
        id: newId(),
        organizationId: owner.organizationId,
        noticeId,
        staffUserId: support.userId,
        nextAttemptAt: new Date(),
      },
    });
    await db.supportTicket.update({
      where: { id: ticket.ticketId },
      data: { status: "CLOSED", closedAt: new Date() },
    });
    await runSupportStaffNoticeRound();
    expect(memoryOutboxFor(support.address)).toHaveLength(0);
    expect((await noticesOf(ticket.ticketId))[0]!.emails[0]!.status).toBe(
      "SKIPPED",
    );

    expect((await purgeSupportStaffNotices()).notices).toBe(0);
    const purged = await purgeSupportStaffNotices(
      new Date(Date.now() + 91 * 24 * 60 * 60 * 1000),
    );
    expect(purged.notices).toBeGreaterThanOrEqual(1);
    expect(await noticesOf(ticket.ticketId)).toEqual([]);
  });
});

describe("facts that stopped being true", () => {
  it("a ticket answered late shows no «SLA vencido» in the list nor in a mail", async () => {
    const owner = (await company(["inventory"])).owner;
    const support = await staffMember("SUPPORT", true);
    const ticket = await openTicket(await admin(owner), "P1");
    const row = await db.supportTicket.findUniqueOrThrow({
      where: { id: ticket.ticketId },
    });
    const view = (await measureTickets([row])).get(ticket.ticketId);
    if (!view || view.unavailable) throw new Error("no SLA");
    const due = view.firstResponse.dueAt!;
    await db.supportTicketMessage.create({
      data: {
        id: newId(),
        organizationId: owner.organizationId,
        ticketId: ticket.ticketId,
        authorUserId: support.userId,
        side: "STAFF",
        body: "Tarde",
        createdAt: new Date(due.getTime() + 60_000),
      },
    });
    await db.supportTicket.update({
      where: { id: ticket.ticketId },
      data: { firstStaffResponseAt: new Date(due.getTime() + 60_000) },
    });
    const later = new Date(due.getTime() + 2 * 60_000);
    const measured = (
      await measureTickets(
        [
          await db.supportTicket.findUniqueOrThrow({
            where: { id: ticket.ticketId },
          }),
        ],
        later,
      )
    ).get(ticket.ticketId);
    if (!measured || measured.unavailable) throw new Error("no SLA");
    expect(measured.firstResponse.state).toBe("breached");
    expect(measured.firstResponse.stoppedAt).not.toBeNull();

    const alerts = await listStaffTicketAlerts(support.userId, later);
    expect(
      alerts?.rows.find((r) => r.ticketId === ticket.ticketId),
    ).toBeUndefined();
    await runSupportStaffNoticeRound(later);
    expect(
      (await noticesOf(ticket.ticketId)).map((n) => n.eventKey),
    ).not.toContain("sla:first:breached");
  });

  it("a mail whose fact was already attended is skipped before sending", async () => {
    const owner = (await company(["inventory"])).owner;
    const support = await staffMember("SUPPORT", true);
    const ticket = await openTicket(await admin(owner));
    const noticeId = newId();
    await db.supportStaffNotice.create({
      data: {
        id: noticeId,
        organizationId: owner.organizationId,
        ticketId: ticket.ticketId,
        kind: "NEW",
        eventKey: "new",
      },
    });
    await db.supportStaffEmail.create({
      data: {
        id: newId(),
        organizationId: owner.organizationId,
        noticeId,
        staffUserId: support.userId,
        nextAttemptAt: new Date(),
      },
    });
    await replyAsStaff(support.userId, ticket.ticketId, {
      body: "Ya lo vimos",
      internal: false,
    });
    await runSupportStaffNoticeRound();
    const email = (await noticesOf(ticket.ticketId))[0]!.emails[0]!;
    expect(email.status).toBe("SKIPPED");
    expect(email.reason).toBe("El ticket ya se atendió.");
    expect(memoryOutboxFor(support.address)).toHaveLength(0);
  });

  it("an account without two steps gets no mail", async () => {
    const owner = (await company(["inventory"])).owner;
    const noMfa = await staffMember("SUPPORT", true);
    await db.user.update({
      where: { id: noMfa.userId },
      data: { twoFactorEnabled: false },
    });
    const ticket = await openTicket(await admin(owner));
    await runSupportStaffNoticeRound();
    expect(await noticesOf(ticket.ticketId)).toEqual([]);
    expect(memoryOutboxFor(noMfa.address)).toHaveLength(0);
  });
});
