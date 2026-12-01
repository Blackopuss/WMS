import { afterAll, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import { grantSupportAccess, isAllowed } from "@/platform/authorization";
import {
  createFileLink,
  purgeOrphanSupportAttachments,
  storeFile,
} from "@/platform/files";
import {
  assignTicket,
  changeTicketPriority,
  changeTicketStatus,
  closeSupportTicket,
  countOpenTicketsByPriority,
  createSupportTicket,
  getCompanyTicket,
  getTicketForStaff,
  listCompanyTickets,
  listTicketsForStaff,
  logTicketTime,
  reopenSupportTicket,
  replyAsStaff,
  replyToSupportTicket,
  type SupportActor,
} from "@/platform/support";
import { db } from "@/server";

import { TEST_PNG } from "../setup/images";
import { company, member, newUser } from "../setup/production";

afterAll(async () => {
  await db.$disconnect();
});

type StaffRole = "ADMIN" | "SUPPORT" | "BILLING" | "VIEWER";

async function staffMember(role: StaffRole): Promise<string> {
  const userId = await newUser(`Personal ${role}`);
  await db.platformStaff.create({ data: { userId, role } });
  return userId;
}

async function newCompany() {
  const { owner } = await company(["inventory"]);
  return owner;
}

const ticketInput = {
  subject: "No puedo registrar una entrada",
  category: "INVENTORY",
  priority: "P2",
  body: "Al guardar la entrada aparece un error.\nDesde ayer.",
};

async function openTicket(actor: SupportActor, input = ticketInput) {
  const result = await createSupportTicket(actor, input);
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result;
}

describe("who opens and reads tickets in a company", () => {
  it("only the titular and Administración; the rest of the roles are refused", async () => {
    const owner = await newCompany();
    const admin = await member(owner.organizationId, ["administrator"]);
    const created = await openTicket(admin);
    expect(created.numberText).toBe("TK-0001");
    expect((await listCompanyTickets(owner)).rows.map((row) => row.id)).toEqual(
      [created.ticketId],
    );
    expect(await getCompanyTicket(owner, created.ticketId)).not.toBeNull();
    for (const roles of [
      ["manager"],
      ["viewer"],
      ["warehouse"],
      ["supervisor"],
      ["operator"],
      ["buyer"],
    ] as const) {
      const person = await member(owner.organizationId, [...roles]);
      await expect(
        createSupportTicket(person, ticketInput),
      ).rejects.toMatchObject({
        code: "permission_denied",
      });
      await expect(listCompanyTickets(person)).rejects.toMatchObject({
        code: "permission_denied",
      });
      await expect(
        getCompanyTicket(person, created.ticketId),
      ).rejects.toMatchObject({ code: "permission_denied" });
      await expect(
        replyToSupportTicket(person, created.ticketId, { body: "Hola" }),
      ).rejects.toMatchObject({ code: "permission_denied" });
    }
  });

  it("a company never reaches the ticket of another one by its id", async () => {
    const a = await newCompany();
    const b = await newCompany();
    const created = await openTicket(a);
    expect(await getCompanyTicket(b, created.ticketId)).toBeNull();
    expect(
      await replyToSupportTicket(b, created.ticketId, { body: "Intruso" }),
    ).toEqual({ ok: false, formError: "Este ticket no existe." });
    expect(await closeSupportTicket(b, created.ticketId)).toEqual({
      ok: false,
      formError: "Este ticket no existe.",
    });
    expect((await listCompanyTickets(b)).total).toBe(0);
    const ticket = await db.supportTicket.findUniqueOrThrow({
      where: { id: created.ticketId },
    });
    expect(ticket.status).toBe("OPEN");
    expect(
      await db.supportTicketMessage.count({
        where: { ticketId: created.ticketId },
      }),
    ).toBe(1);
  });

  it("platform staff inside the company with the support window never reads tickets", async () => {
    const owner = await newCompany();
    await openTicket(owner);
    await grantSupportAccess(owner);
    const support = await staffMember("SUPPORT");
    expect(
      await isAllowed(owner.organizationId, support, "inventory.product.read"),
    ).toBe(true);
    expect(
      await isAllowed(
        owner.organizationId,
        support,
        "platform.support_ticket.read",
      ),
    ).toBe(false);
    expect(
      await isAllowed(
        owner.organizationId,
        support,
        "platform.support_ticket.create",
      ),
    ).toBe(false);
    await expect(
      listCompanyTickets({
        organizationId: owner.organizationId,
        userId: support,
      }),
    ).rejects.toMatchObject({ code: "permission_denied" });
  });

  it("validates what is written and records the creation in the company log", async () => {
    const owner = await newCompany();
    expect(
      await createSupportTicket(owner, {
        subject: "  ",
        category: "NADA",
        priority: "P9",
        body: "",
      }),
    ).toMatchObject({
      ok: false,
      fieldErrors: {
        subject: expect.any(String),
        category: expect.any(String),
        priority: expect.any(String),
        body: expect.any(String),
      },
    });
    const created = await openTicket(owner);
    const events = await db.auditEvent.findMany({
      where: {
        organizationId: owner.organizationId,
        action: "support_ticket.created",
      },
    });
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events[0]!.metadata)).toContain(created.numberText);
    expect(JSON.stringify(events[0]!.metadata)).not.toContain("Desde ayer");
  });
});

describe("states of a ticket", () => {
  it("follows the flow of both sides and the database refuses the rest", async () => {
    const owner = await newCompany();
    const staff = await staffMember("SUPPORT");
    const { ticketId } = await openTicket(owner);
    expect(await changeTicketStatus(staff, ticketId, "IN_REVIEW")).toEqual({
      ok: true,
    });
    expect(
      await changeTicketStatus(staff, ticketId, "WAITING_CUSTOMER"),
    ).toEqual({ ok: true });
    expect(
      await replyToSupportTicket(owner, ticketId, { body: "Ya lo intenté." }),
    ).toMatchObject({ ok: true });
    expect(
      (await db.supportTicket.findUniqueOrThrow({ where: { id: ticketId } }))
        .status,
    ).toBe("IN_PROGRESS");
    expect(await reopenSupportTicket(owner, ticketId)).toMatchObject({
      ok: false,
    });
    expect(await changeTicketStatus(staff, ticketId, "RESOLVED")).toEqual({
      ok: true,
    });
    const resolved = await db.supportTicket.findUniqueOrThrow({
      where: { id: ticketId },
    });
    expect(resolved.resolvedAt).not.toBeNull();
    expect(await reopenSupportTicket(owner, ticketId)).toMatchObject({
      ok: true,
    });
    const reopened = await db.supportTicket.findUniqueOrThrow({
      where: { id: ticketId },
    });
    expect(reopened).toMatchObject({ status: "IN_PROGRESS", resolvedAt: null });
    expect(await changeTicketStatus(staff, ticketId, "OPEN")).toMatchObject({
      ok: false,
    });
    expect(await closeSupportTicket(owner, ticketId)).toMatchObject({
      ok: true,
    });
    expect(await closeSupportTicket(owner, ticketId)).toMatchObject({
      ok: true,
      repeated: true,
    });
    expect(
      await replyToSupportTicket(owner, ticketId, { body: "¿Sigue?" }),
    ).toMatchObject({ ok: false });
    expect(
      await changeTicketStatus(staff, ticketId, "IN_PROGRESS"),
    ).toMatchObject({ ok: false });
    expect(
      await replyAsStaff(staff, ticketId, { body: "Hola", internal: false }),
    ).toMatchObject({ ok: false });
    await expect(
      db.supportTicket.update({
        where: { id: ticketId },
        data: { status: "IN_PROGRESS", closedAt: null },
      }),
    ).rejects.toThrow();
    await expect(
      db.supportTicket.update({
        where: { id: ticketId },
        data: { priority: "P1" },
      }),
    ).rejects.toThrow();
    await expect(
      db.supportTicket.delete({ where: { id: ticketId } }),
    ).rejects.toThrow();
    const [message] = await db.supportTicketMessage.findMany({
      where: { ticketId },
      take: 1,
    });
    await expect(
      db.supportTicketMessage.update({
        where: { id: message!.id },
        data: { body: "Cambiado" },
      }),
    ).rejects.toThrow();
    await expect(
      db.supportTicketMessage.delete({ where: { id: message!.id } }),
    ).rejects.toThrow();
    const opened = await openTicket(owner);
    await expect(
      db.supportTicket.update({
        where: { id: opened.ticketId },
        data: { subject: "Otro asunto" },
      }),
    ).rejects.toThrow();
    await expect(
      db.supportTicketMessage.create({
        data: {
          id: newId(),
          organizationId: owner.organizationId,
          ticketId: opened.ticketId,
          authorUserId: owner.userId,
          side: "CLIENT",
          internal: true,
          body: "Nota que no debe existir",
        },
      }),
    ).rejects.toThrow();
  });
});

describe("the staff attends tickets", () => {
  it("BILLING, VIEWER and people outside the staff are refused and logged", async () => {
    const owner = await newCompany();
    const { ticketId } = await openTicket(owner);
    const outsider = await newUser("Fuera");
    for (const userId of [
      await staffMember("BILLING"),
      await staffMember("VIEWER"),
      outsider,
    ]) {
      expect((await listTicketsForStaff(userId)).rows).toEqual([]);
      expect(await getTicketForStaff(userId, ticketId)).toBeNull();
      expect(await countOpenTicketsByPriority(userId)).toBeNull();
      expect(
        await replyAsStaff(userId, ticketId, { body: "Hola", internal: false }),
      ).toEqual({
        ok: false,
        formError: "No tienes permiso para atender tickets.",
      });
      expect(
        await changeTicketStatus(userId, ticketId, "RESOLVED"),
      ).toMatchObject({ ok: false });
      const denied = await db.platformAuditEvent.findMany({
        where: { actorUserId: userId, outcome: "DENIED" },
      });
      expect(denied.length).toBeGreaterThan(0);
    }
    expect(
      (await db.supportTicket.findUniqueOrThrow({ where: { id: ticketId } }))
        .status,
    ).toBe("OPEN");
  });

  it("sees the reporter's name and standing, never an email; internal notes never reach the company", async () => {
    const owner = await newCompany();
    const admin = await member(owner.organizationId, ["administrator"]);
    const staff = await staffMember("ADMIN");
    const { ticketId, numberText } = await openTicket(admin);
    expect(
      await replyAsStaff(staff, ticketId, {
        body: "Revisando el registro del servidor.",
        internal: true,
      }),
    ).toEqual({ ok: true });
    expect(
      await replyAsStaff(staff, ticketId, {
        body: "¿Qué producto era?",
        internal: false,
      }),
    ).toEqual({ ok: true });
    const view = await getTicketForStaff(staff, ticketId);
    expect(view?.reporter).toEqual({
      name: expect.stringContaining("administrator"),
      standing: "admin",
    });
    expect(JSON.stringify(view)).not.toMatch(/@example\.test/);
    expect(view?.messages.map((message) => message.internal)).toEqual([
      false,
      true,
      false,
    ]);
    expect(view?.firstStaffResponseAt).not.toBeNull();
    const client = await getCompanyTicket(owner, ticketId);
    expect(client?.messages.map((message) => message.body)).toEqual([
      ticketInput.body,
      "¿Qué producto era?",
    ]);
    for (const message of client!.messages) {
      expect(Object.keys(message)).not.toContain("internal");
    }
    expect(JSON.stringify(client)).not.toContain("Revisando el registro");
    expect(client?.messages[1]?.authorName).toBe("Soporte de WARESYS");
    const notices = await db.notification.findMany({
      where: {
        organizationId: owner.organizationId,
        typeKey: "support.ticket_answered",
      },
    });
    expect(notices.map((notice) => notice.recipientUserId).sort()).toEqual(
      [owner.userId, admin.userId].sort(),
    );
    expect(notices.every((notice) => notice.text.includes(numberText))).toBe(
      true,
    );
    expect(notices.some((notice) => notice.text.includes("producto era"))).toBe(
      false,
    );
    const events = await db.platformAuditEvent.findMany({
      where: { actorUserId: staff, outcome: "SUCCESS" },
      orderBy: { createdAt: "asc" },
    });
    expect(events.map((event) => event.action)).toEqual([
      "console.ticket_internal_note",
      "console.ticket_replied",
    ]);
    expect(
      events.every((e) => e.eventOrganizationId === owner.organizationId),
    ).toBe(true);
    expect(events[1]?.metadata).toEqual({ ticket: numberText });
    expect(JSON.stringify(events)).not.toContain("producto era");
  });

  it("an attachment of an internal note never reaches the company", async () => {
    const owner = await newCompany();
    const staff = await staffMember("SUPPORT");
    const { ticketId } = await openTicket(owner);
    await replyAsStaff(staff, ticketId, { body: "Nota", internal: true });
    const note = await db.supportTicketMessage.findFirstOrThrow({
      where: { ticketId, internal: true },
    });
    const fileId = newId();
    await db.storedFile.create({
      data: {
        id: fileId,
        organizationId: owner.organizationId,
        purpose: "support_attachment",
        name: "interna.png",
        contentType: "image/png",
        size: 3,
        sha256: "0".repeat(64),
        storageKey: `${owner.organizationId}/${fileId}`,
        createdByUserId: staff,
      },
    });
    await db.supportTicketAttachment.create({
      data: {
        id: newId(),
        organizationId: owner.organizationId,
        ticketId,
        messageId: note.id,
        fileId,
      },
    });
    const client = await getCompanyTicket(owner, ticketId);
    expect(JSON.stringify(client)).not.toContain("interna.png");
    const view = await getTicketForStaff(staff, ticketId);
    expect(JSON.stringify(view)).toContain("interna.png");
  });

  it("changes priority, assigns only to staff who attends and logs time", async () => {
    const owner = await newCompany();
    const staff = await staffMember("SUPPORT");
    const colleague = await staffMember("ADMIN");
    const billing = await staffMember("BILLING");
    const { ticketId } = await openTicket(owner);
    expect(await changeTicketPriority(staff, ticketId, "P1")).toEqual({
      ok: true,
    });
    expect(await changeTicketPriority(staff, ticketId, "P1")).toEqual({
      ok: true,
      repeated: true,
    });
    expect(await assignTicket(staff, ticketId, billing)).toMatchObject({
      ok: false,
      fieldErrors: { assignee: expect.any(String) },
    });
    expect(await assignTicket(staff, ticketId, colleague)).toEqual({
      ok: true,
    });
    expect(
      await logTicketTime(staff, ticketId, { minutes: "0", note: "" }),
    ).toMatchObject({
      ok: false,
      fieldErrors: { minutes: expect.any(String) },
    });
    expect(
      await logTicketTime(staff, ticketId, { minutes: "1441", note: "" }),
    ).toMatchObject({ ok: false });
    expect(
      await logTicketTime(staff, ticketId, { minutes: "1.5", note: "" }),
    ).toMatchObject({ ok: false });
    expect(
      await logTicketTime(staff, ticketId, {
        minutes: "25",
        note: "Revisión de bitácora",
      }),
    ).toEqual({ ok: true });
    const view = await getTicketForStaff(staff, ticketId);
    expect(view).toMatchObject({
      priority: "P1",
      totalMinutes: 25,
      assignee: { userId: colleague },
    });
    expect((await countOpenTicketsByPriority(staff))?.P1).toBeGreaterThan(0);
    const actions = (
      await db.platformAuditEvent.findMany({
        where: { actorUserId: staff, outcome: "SUCCESS" },
        orderBy: { createdAt: "asc" },
      })
    ).map((event) => event.action);
    expect(actions).toEqual([
      "console.ticket_priority_changed",
      "console.ticket_assigned",
      "console.ticket_time_logged",
    ]);
    const entry = await db.supportTicketTimeEntry.findFirstOrThrow({
      where: { ticketId },
    });
    await expect(
      db.supportTicketTimeEntry.update({
        where: { id: entry.id },
        data: { minutes: 50 },
      }),
    ).rejects.toThrow();
  });

  it("lists every company by priority and then by age, with filters", async () => {
    const a = await newCompany();
    const b = await newCompany();
    const staff = await staffMember("SUPPORT");
    const low = await openTicket(a, { ...ticketInput, priority: "P4" });
    const high = await openTicket(b, { ...ticketInput, priority: "P1" });
    const ids: string[] = [];
    for (let page = 1; ; page += 1) {
      const list = await listTicketsForStaff(staff, { filter: "all", page });
      ids.push(...list.rows.map((row) => row.id));
      if (page >= list.pages) break;
    }
    expect(ids.indexOf(high.ticketId)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(high.ticketId)).toBeLessThan(ids.indexOf(low.ticketId));
    const onlyB = await listTicketsForStaff(staff, {
      company: (
        await db.organization.findUniqueOrThrow({
          where: { id: b.organizationId },
        })
      ).name,
    });
    expect(onlyB.rows.map((row) => row.id)).toContain(high.ticketId);
    expect(onlyB.rows.map((row) => row.id)).not.toContain(low.ticketId);
    const lowOnly = await listTicketsForStaff(staff, { priority: "P4" });
    expect(lowOnly.rows.every((row) => row.priority === "P4")).toBe(true);
  });
});

describe("attachments", () => {
  it("are stored pending a security review and nobody can download them", async () => {
    const owner = await newCompany();
    const created = await createSupportTicket(owner, ticketInput, [
      { name: "pantalla.png", bytes: TEST_PNG },
    ]);
    expect(created).toMatchObject({ ok: true });
    if (!created.ok) return;
    const attachment = await db.supportTicketAttachment.findFirstOrThrow({
      where: { ticketId: created.ticketId },
    });
    expect(attachment.scanStatus).toBe("PENDING");
    const client = await getCompanyTicket(owner, created.ticketId);
    expect(client?.messages[0]?.attachments).toEqual([
      expect.objectContaining({
        name: "pantalla.png",
        scanStatus: "PENDING",
        downloadable: false,
      }),
    ]);
    expect(await createFileLink(owner, attachment.fileId)).toEqual({
      ok: false,
      reason: "not_found",
    });
    await expect(
      db.supportTicketAttachment.update({
        where: { id: attachment.id },
        data: { fileId: newId() },
      }),
    ).rejects.toThrow();
    await db.supportTicketAttachment.update({
      where: { id: attachment.id },
      data: { scanStatus: "INFECTED" },
    });
  });

  it("refuses what is not an image or too many, without leaving anything", async () => {
    const owner = await newCompany();
    const files = () =>
      db.storedFile.count({
        where: { organizationId: owner.organizationId, deletedAt: null },
      });
    const before = await files();
    expect(
      await createSupportTicket(owner, ticketInput, [
        { name: "nota.png", bytes: new TextEncoder().encode("no es imagen") },
      ]),
    ).toMatchObject({
      ok: false,
      fieldErrors: { attachments: expect.any(String) },
    });
    expect(
      await createSupportTicket(
        owner,
        ticketInput,
        Array.from({ length: 4 }, (_, index) => ({
          name: `p${index}.png`,
          bytes: TEST_PNG,
        })),
      ),
    ).toMatchObject({
      ok: false,
      fieldErrors: { attachments: "Adjunta hasta 3 imágenes por mensaje." },
    });
    expect(
      await createSupportTicket(owner, { ...ticketInput, subject: "" }, [
        { name: "p.png", bytes: TEST_PNG },
      ]),
    ).toMatchObject({ ok: false });
    expect(await files()).toBe(before);
    expect(
      await db.supportTicket.count({
        where: { organizationId: owner.organizationId },
      }),
    ).toBe(0);
  });
});

describe("findings of the independent review", () => {
  it("an internal note never moves the last update the company sees", async () => {
    const owner = await newCompany();
    const created = await openTicket(owner);
    const before = await getCompanyTicket(owner, created.ticketId);
    const admin = await staffMember("ADMIN");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(
      await replyAsStaff(admin, created.ticketId, {
        body: "Nota solo para el equipo",
        internal: true,
      }),
    ).toMatchObject({ ok: true });
    expect(await assignTicket(admin, created.ticketId, admin)).toMatchObject({
      ok: true,
    });
    const after = await getCompanyTicket(owner, created.ticketId);
    expect(after?.updatedAt).toEqual(before?.updatedAt);
    const row = (await listCompanyTickets(owner)).rows[0];
    expect(row?.updatedAt).toEqual(before?.updatedAt);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await replyAsStaff(admin, created.ticketId, {
      body: "Ya lo revisamos.",
      internal: false,
    });
    const answered = await getCompanyTicket(owner, created.ticketId);
    expect(answered!.updatedAt.getTime()).toBeGreaterThan(
      before!.updatedAt.getTime(),
    );
  });

  it("a person outside the staff never learns whether an id attends tickets", async () => {
    const owner = await newCompany();
    const created = await openTicket(owner);
    const admin = await staffMember("ADMIN");
    for (const wanted of [admin, newId()]) {
      expect(
        await assignTicket(
          await staffMember("VIEWER"),
          created.ticketId,
          wanted,
        ),
      ).toMatchObject({ ok: false, formError: expect.any(String) });
    }
  });

  it("an attachment never linked to a ticket is removed after a day and frees its space", async () => {
    const owner = await newCompany();
    const stored = await storeFile(owner, {
      purpose: "support_attachment",
      name: "suelta.png",
      bytes: TEST_PNG,
    });
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    const linked = await createSupportTicket(owner, ticketInput, [
      { name: "ligada.png", bytes: TEST_PNG },
    ]);
    expect(linked.ok).toBe(true);
    const later = new Date(Date.now() + 25 * 3600 * 1000);
    expect(
      await purgeOrphanSupportAttachments(owner.organizationId, { now: later }),
    ).toBe(1);
    const loose = await db.storedFile.findUniqueOrThrow({
      where: { id: stored.fileId },
    });
    expect(loose.deletedAt).not.toBeNull();
    const attached = await db.supportTicketAttachment.findMany({
      where: { organizationId: owner.organizationId },
      select: { file: { select: { deletedAt: true } } },
    });
    expect(attached.map((a) => a.file.deletedAt)).toEqual([null]);
  });

  it("only the support area writes platform events inside a company transaction", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const users: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) {
          if (entry !== "generated") walk(path);
        } else if (
          /\.tsx?$/.test(entry) &&
          readFileSync(path, "utf8").includes("platformAuditWriterOf")
        ) {
          users.push(path.replaceAll("\\", "/"));
        }
      }
    };
    walk("src");
    expect(users.sort()).toEqual([
      "src/platform/knowledge/ticket-links.ts",
      "src/platform/support/console.ts",
      "src/server/index.ts",
      "src/server/tenant-db.ts",
    ]);
  });
});

describe("at the same time", () => {
  it("numbers tickets one after another", async () => {
    const owner = await newCompany();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => createSupportTicket(owner, ticketInput)),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    const numbers = (
      await db.supportTicket.findMany({
        where: { organizationId: owner.organizationId },
        select: { number: true },
      })
    )
      .map((row) => row.number)
      .sort((x, y) => x - y);
    expect(numbers).toEqual([1, 2, 3, 4, 5]);
  });

  it("two answers and two changes of state are applied one after the other", async () => {
    const owner = await newCompany();
    const staff = await staffMember("SUPPORT");
    const { ticketId } = await openTicket(owner);
    await changeTicketStatus(staff, ticketId, "WAITING_CUSTOMER");
    const replies = await Promise.all([
      replyToSupportTicket(owner, ticketId, { body: "Primera" }),
      replyToSupportTicket(owner, ticketId, { body: "Segunda" }),
      replyAsStaff(staff, ticketId, { body: "Del personal", internal: false }),
    ]);
    expect(replies.every((result) => result.ok)).toBe(true);
    expect(await db.supportTicketMessage.count({ where: { ticketId } })).toBe(
      4,
    );
    expect(
      (await db.supportTicket.findUniqueOrThrow({ where: { id: ticketId } }))
        .status,
    ).toBe("IN_PROGRESS");
    const changes = await Promise.all([
      closeSupportTicket(owner, ticketId),
      changeTicketStatus(staff, ticketId, "RESOLVED"),
    ]);
    const final = await db.supportTicket.findUniqueOrThrow({
      where: { id: ticketId },
    });
    expect(changes[0]).toMatchObject({ ok: true });
    expect(final.status).toBe("CLOSED");
    expect(final.closedAt).not.toBeNull();
  });
});
