import { readFileSync } from "node:fs";

import { afterAll, describe, expect, it } from "vitest";

import { newId } from "@/lib";
import {
  archiveArticle,
  createArticle,
  editPublishedArticle,
  getArticle,
  linkArticleToTicket,
  listArticles,
  listTicketArticles,
  publishDraft,
  restoreArticle,
  saveDraft,
  searchArticles,
  unlinkArticleFromTicket,
} from "@/platform/knowledge";
import {
  changeTicketStatus,
  createSupportTicket,
  getCompanyTicket,
} from "@/platform/support";
import { db, forOrganization } from "@/server";

import { company, newUser } from "../setup/production";

afterAll(async () => {
  await db.$disconnect();
});

type StaffRole = "ADMIN" | "SUPPORT" | "BILLING" | "VIEWER";

const stamp = Date.now().toString(36);
let counter = 0;

function unique(text: string): string {
  counter += 1;
  return `${text} ${stamp} ${counter}`;
}

async function staffMember(role: StaffRole): Promise<string> {
  const userId = await newUser(`Personal ${role}`);
  await db.platformStaff.create({ data: { userId, role } });
  return userId;
}

const NO_PERMISSION = {
  ok: false,
  formError: "No tienes permiso para cambiar la base de conocimiento.",
};

async function article(
  authorId: string,
  options: { publish?: boolean; title?: string; body?: string } = {},
) {
  const result = await createArticle(authorId, {
    title: options.title ?? unique("Restablecer el PIN"),
    category: "ACCESS",
    body: options.body ?? "Pasos:\n- Abrir Equipo\n- Cambiar el PIN",
    publish: options.publish ?? true,
  });
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.articleId;
}

const CHANGED =
  "Alguien cambió este artículo mientras lo editabas. Revisa lo que quedó y vuelve a guardar tus cambios.";

async function revisionOf(id: string): Promise<number> {
  return (await db.kbArticle.findUniqueOrThrow({ where: { id } })).revision;
}

async function ticket() {
  const { owner } = await company(["inventory"]);
  const created = await createSupportTicket(owner, {
    subject: "No puedo entrar con mi PIN",
    category: "ACCESS",
    priority: "P2",
    body: "La terminal no acepta el PIN.",
  });
  if (!created.ok) throw new Error(JSON.stringify(created));
  return { owner, ticketId: created.ticketId };
}

describe("who writes and reads the knowledge base", () => {
  it("ADMIN and SUPPORT write; BILLING, VIEWER and anyone else are refused and recorded", async () => {
    for (const role of ["ADMIN", "SUPPORT"] as const) {
      const id = await staffMember(role);
      expect(
        (
          await createArticle(id, {
            title: unique("Artículo"),
            category: "OTHER",
            body: "Texto",
          })
        ).ok,
      ).toBe(true);
    }
    const outsider = await newUser("No es personal");
    for (const id of [
      await staffMember("BILLING"),
      await staffMember("VIEWER"),
      outsider,
    ]) {
      const before = await db.kbArticle.count();
      expect(
        await createArticle(id, {
          title: unique("Intruso"),
          category: "OTHER",
          body: "Texto",
        }),
      ).toEqual(NO_PERMISSION);
      expect(await db.kbArticle.count()).toBe(before);
      const denied = await db.platformAuditEvent.findFirst({
        where: {
          actorUserId: id,
          outcome: "DENIED",
          targetId: "console.kb.manage",
        },
      });
      expect(denied).not.toBeNull();
    }
  });

  it("readers see only published articles; drafts and archived do not exist for them", async () => {
    const admin = await staffMember("ADMIN");
    const word = `palabra${stamp}${++counter}`;
    const published = await article(admin, { body: `Publicado ${word}` });
    const draft = await article(admin, {
      publish: false,
      body: `Borrador ${word}`,
    });
    const archived = await article(admin, { body: `Archivado ${word}` });
    expect((await archiveArticle(admin, archived)).ok).toBe(true);

    for (const role of ["BILLING", "VIEWER"] as const) {
      const reader = await staffMember(role);
      const list = await listArticles(reader, { search: word });
      expect(list.rows.map((row) => row.id)).toEqual([published]);
      expect(await getArticle(reader, published)).not.toBeNull();
      expect(await getArticle(reader, draft)).toBeNull();
      expect(await getArticle(reader, archived)).toBeNull();
      expect(
        (await listArticles(reader, { search: word, status: "all" })).rows,
      ).toHaveLength(1);
      expect(
        (await searchArticles(reader, word, 10)).map((row) => row.id),
      ).toEqual([published]);
    }
    const manager = await staffMember("SUPPORT");
    expect(
      (await listArticles(manager, { search: word })).rows
        .map((row) => row.id)
        .sort(),
    ).toEqual([published, draft].sort());
    expect(
      (await listArticles(manager, { search: word, status: "all" })).rows,
    ).toHaveLength(3);
    expect(await getArticle(manager, archived)).not.toBeNull();

    const outsider = await newUser("No es personal");
    expect((await listArticles(outsider, { search: word })).rows).toEqual([]);
    expect(await getArticle(outsider, published)).toBeNull();
    expect(await searchArticles(outsider, word, 10)).toEqual([]);
  });
});

describe("versions", () => {
  it("a draft changes in place; publishing and each later edit create an immutable version", async () => {
    const author = await staffMember("SUPPORT");
    const id = await article(author, { publish: false, body: "Primero" });
    expect(await db.kbArticleVersion.count({ where: { articleId: id } })).toBe(
      0,
    );
    const saved = await saveDraft(author, id, {
      title: "Restablecer el PIN de una terminal",
      category: "ACCESS",
      body: "Segundo",
    });
    expect(saved.ok).toBe(true);
    expect(await db.kbArticleVersion.count({ where: { articleId: id } })).toBe(
      0,
    );
    const published = await publishDraft(author, id, {
      title: "Restablecer el PIN de una terminal",
      category: "ACCESS",
      body: "Segundo",
    });
    expect(published).toMatchObject({ ok: true, version: 1 });
    expect(
      await editPublishedArticle(author, id, {
        title: "Restablecer el PIN de una terminal",
        category: "ACCESS",
        body: "Tercero",
        reason: "",
      }),
    ).toEqual({
      ok: false,
      fieldErrors: { reason: "Escribe el motivo del cambio." },
    });
    expect(
      await editPublishedArticle(author, id, {
        title: "Restablecer el PIN de una terminal",
        category: "ACCESS",
        body: "Tercero",
        reason: "Se aclaró el paso",
        expectedRevision: String(await revisionOf(id)),
      }),
    ).toMatchObject({ ok: true, version: 2 });
    expect(
      await editPublishedArticle(author, id, {
        title: "Restablecer el PIN de una terminal",
        category: "ACCESS",
        body: "Cuarto",
        reason: "Otro cambio",
        expectedRevision: String((await revisionOf(id)) - 1),
      }),
    ).toEqual({ ok: false, formError: CHANGED });

    const detail = await getArticle(author, id, { compare: 2 });
    expect(detail?.versions.map((version) => version.number)).toEqual([2, 1]);
    expect(detail?.versions[1]?.reason).toBe("Primera publicación");
    expect(detail?.body).toBe("Tercero");
    expect(detail?.comparison?.lines).toContainEqual({
      kind: "removed",
      text: "Segundo",
    });
    expect(detail?.comparison?.lines).toContainEqual({
      kind: "added",
      text: "Tercero",
    });

    await expect(
      db.kbArticleVersion.updateMany({
        where: { articleId: id },
        data: { body: "Cambiado" },
      }),
    ).rejects.toThrow(/versions never change/);
    await expect(
      db.kbArticleVersion.deleteMany({ where: { articleId: id } }),
    ).rejects.toThrow(/never deleted/);
    await expect(db.kbArticle.delete({ where: { id } })).rejects.toThrow(
      /never deleted/,
    );
    await expect(
      db.kbArticle.update({ where: { id }, data: { key: "otra-clave" } }),
    ).rejects.toThrow(/never change/);
  });

  it("archiving is reversible and returns the article to what it was", async () => {
    const author = await staffMember("ADMIN");
    const published = await article(author);
    const draft = await article(author, { publish: false });
    for (const id of [published, draft]) {
      expect((await archiveArticle(author, id)).ok).toBe(true);
      expect(await archiveArticle(author, id)).toMatchObject({
        ok: true,
        repeated: true,
      });
      expect(
        await editPublishedArticle(author, id, {
          title: "Título nuevo",
          category: "ACCESS",
          body: "Texto",
          reason: "Motivo",
        }),
      ).toMatchObject({ ok: false });
      expect((await restoreArticle(author, id)).ok).toBe(true);
    }
    expect(
      (await db.kbArticle.findUniqueOrThrow({ where: { id: published } }))
        .status,
    ).toBe("PUBLISHED");
    expect(
      (await db.kbArticle.findUniqueOrThrow({ where: { id: draft } })).status,
    ).toBe("DRAFT");
  });

  it("refuses links that leave the application and keeps markup as text", async () => {
    const author = await staffMember("ADMIN");
    const result = await createArticle(author, {
      title: unique("Con enlace"),
      category: "OTHER",
      body: "Mira [aquí](https://evil.example)",
    });
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { body: expect.stringContaining("Los enlaces") },
    });
    const id = await article(author, {
      body: '<img src=x onerror="alert(1)"> [Soporte](/interno/soporte)',
    });
    expect((await getArticle(author, id))?.body).toBe(
      '<img src=x onerror="alert(1)"> [Soporte](/interno/soporte)',
    );
  });

  it("keys are stable and never repeat", async () => {
    const author = await staffMember("ADMIN");
    const title = unique("Clave repetida");
    const first = await article(author, { title });
    const second = await article(author, { title });
    const keys = await db.kbArticle.findMany({
      where: { id: { in: [first, second] } },
      select: { id: true, key: true },
    });
    const byId = new Map(keys.map((row) => [row.id, row.key]));
    expect(byId.get(second)).toBe(`${byId.get(first)}-2`);
    await editPublishedArticle(author, first, {
      title: unique("Otro título"),
      category: "ACCESS",
      body: "Texto",
      reason: "Cambio de título",
    });
    expect(
      (await db.kbArticle.findUniqueOrThrow({ where: { id: first } })).key,
    ).toBe(byId.get(first));
  });
});

describe("search", () => {
  it("treats %, _ and \\ as text", async () => {
    const author = await staffMember("ADMIN");
    const tag = `t${stamp}${++counter}`;
    const literal = await article(author, { body: `${tag} descuento 50%_off` });
    await article(author, { body: `${tag} descuento 50 por ciento` });
    expect(
      (await searchArticles(author, `${tag} 50%_`, 10)).map((row) => row.id),
    ).toEqual([literal]);
    expect(await searchArticles(author, `${tag} \\`, 10)).toEqual([]);
    expect(
      (await listArticles(author, { search: `${tag} %` })).rows.map(
        (row) => row.id,
      ),
    ).toEqual([literal]);
  });

  it("caps the limit", async () => {
    const author = await staffMember("ADMIN");
    const tag = `cap${stamp}${++counter}`;
    for (let index = 0; index < 22; index += 1) {
      await article(author, { body: `${tag} número ${index}` });
    }
    expect(await searchArticles(author, tag, 100)).toHaveLength(20);
    expect(await searchArticles(author, tag, 0)).toHaveLength(1);
  });
});

describe("articles linked to tickets", () => {
  it("whoever attends tickets links and unlinks published articles; the company sees nothing", async () => {
    const support = await staffMember("SUPPORT");
    const { owner, ticketId } = await ticket();
    const published = await article(support);
    const draft = await article(support, { publish: false });
    expect(await linkArticleToTicket(support, ticketId, draft)).toEqual({
      ok: false,
      formError: "Ese artículo no existe o no está publicado.",
    });
    expect(await linkArticleToTicket(support, ticketId, published)).toEqual({
      ok: true,
    });
    expect(await linkArticleToTicket(support, ticketId, published)).toEqual({
      ok: true,
      repeated: true,
    });
    const links = await listTicketArticles(support, ticketId);
    expect(links.map((link) => link.articleId)).toEqual([published]);

    const view = await getCompanyTicket(owner, ticketId);
    expect(JSON.stringify(view)).not.toContain(published);

    expect(
      await unlinkArticleFromTicket(support, ticketId, links[0]!.linkId),
    ).toEqual({ ok: true });
    expect(
      await unlinkArticleFromTicket(support, ticketId, links[0]!.linkId),
    ).toEqual({ ok: true, repeated: true });
    expect(await listTicketArticles(support, ticketId)).toEqual([]);
    expect(await linkArticleToTicket(support, ticketId, published)).toEqual({
      ok: true,
    });
    const rows = await db.supportTicketArticle.findMany({
      where: { ticketId },
      orderBy: { id: "asc" },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      activeKey: null,
      unlinkedByUserId: support,
    });
    expect(rows[1]).toMatchObject({ activeKey: published, unlinkedAt: null });

    await expect(
      db.supportTicketArticle.delete({ where: { id: rows[0]!.id } }),
    ).rejects.toThrow(/never deleted/);
    await expect(
      db.supportTicketArticle.update({
        where: { id: rows[0]!.id },
        data: {
          activeKey: published,
          unlinkedAt: null,
          unlinkedByUserId: null,
        },
      }),
    ).rejects.toThrow(/stays unlinked/);

    const events = await db.platformAuditEvent.findMany({
      where: {
        actorUserId: support,
        action: {
          in: [
            "console.ticket_article_linked",
            "console.ticket_article_unlinked",
          ],
        },
      },
    });
    expect(events).toHaveLength(3);
    expect(new Set(events.map((event) => event.eventOrganizationId))).toEqual(
      new Set([owner.organizationId]),
    );
  });

  it("BILLING, VIEWER and anyone else cannot link nor see the links", async () => {
    const support = await staffMember("SUPPORT");
    const { ticketId } = await ticket();
    const published = await article(support);
    await linkArticleToTicket(support, ticketId, published);
    const [link] = await listTicketArticles(support, ticketId);
    for (const id of [
      await staffMember("BILLING"),
      await staffMember("VIEWER"),
      await newUser("No es personal"),
    ]) {
      expect(await linkArticleToTicket(id, ticketId, published)).toMatchObject({
        ok: false,
      });
      expect(
        await unlinkArticleFromTicket(id, ticketId, link!.linkId),
      ).toMatchObject({ ok: false });
      expect(await listTicketArticles(id, ticketId)).toEqual([]);
    }
    expect(await listTicketArticles(support, ticketId)).toHaveLength(1);
  });

  it("a link belongs to the company of its ticket", async () => {
    const support = await staffMember("SUPPORT");
    const a = await ticket();
    const b = await ticket();
    const published = await article(support);
    await linkArticleToTicket(support, a.ticketId, published);
    expect(
      await forOrganization(a.owner.organizationId).supportTicketArticle.count({
        where: { ticketId: a.ticketId },
      }),
    ).toBe(1);
    expect(
      await forOrganization(
        b.owner.organizationId,
      ).supportTicketArticle.count(),
    ).toBe(0);
    const [link] = await listTicketArticles(support, a.ticketId);
    expect(
      await unlinkArticleFromTicket(support, b.ticketId, link!.linkId),
    ).toEqual({
      ok: false,
      formError: "Ese artículo no está ligado a este ticket.",
    });
    expect(await linkArticleToTicket(support, newId(), published)).toEqual({
      ok: false,
      formError: "Este ticket no existe.",
    });
  });
});

describe("closed tickets", () => {
  it("neither get nor lose linked articles", async () => {
    const support = await staffMember("SUPPORT");
    const { ticketId } = await ticket();
    const first = await article(support);
    const second = await article(support);
    await linkArticleToTicket(support, ticketId, first);
    const [link] = await listTicketArticles(support, ticketId);
    expect((await changeTicketStatus(support, ticketId, "CLOSED")).ok).toBe(
      true,
    );
    const closed = {
      ok: false,
      formError:
        "Este ticket ya está cerrado: sus artículos ligados ya no cambian.",
    };
    expect(await linkArticleToTicket(support, ticketId, second)).toEqual(
      closed,
    );
    expect(
      await unlinkArticleFromTicket(support, ticketId, link!.linkId),
    ).toEqual(closed);
    expect(
      (await listTicketArticles(support, ticketId)).map((row) => row.articleId),
    ).toEqual([first]);
  });
});

describe("the platform log", () => {
  it("records every change with the key and never the text", async () => {
    const author = await staffMember("ADMIN");
    const secretWord = `cuerpo${stamp}${++counter}`;
    const id = await article(author, { publish: false, body: secretWord });
    await saveDraft(author, id, {
      title: unique("Registro"),
      category: "OTHER",
      body: `${secretWord} 2`,
    });
    await publishDraft(author, id, {
      title: unique("Registro"),
      category: "OTHER",
      body: `${secretWord} 2`,
    });
    await editPublishedArticle(author, id, {
      title: unique("Registro"),
      category: "OTHER",
      body: `${secretWord} 3`,
      reason: "Cambio",
    });
    await archiveArticle(author, id);
    await restoreArticle(author, id);
    const events = await db.platformAuditEvent.findMany({
      where: { targetType: "kb_article", targetId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(events.map((event) => event.action)).toEqual([
      "console.kb_article_created",
      "console.kb_draft_saved",
      "console.kb_article_published",
      "console.kb_article_edited",
      "console.kb_article_archived",
      "console.kb_article_restored",
    ]);
    expect(JSON.stringify(events)).not.toContain(secretWord);
  });
});

describe("at the same time", () => {
  it("two edits of the same version: one wins, the other is told", async () => {
    const author = await staffMember("ADMIN");
    const id = await article(author);
    const revision = await revisionOf(id);
    const results = await Promise.all(
      ["A", "B"].map((text) =>
        editPublishedArticle(author, id, {
          title: "Restablecer el PIN",
          category: "ACCESS",
          body: text,
          reason: `Cambio ${text}`,
          expectedRevision: String(revision),
        }),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await db.kbArticleVersion.count({ where: { articleId: id } })).toBe(
      2,
    );
  });

  it("edits without a version check line up as 2, 3, 4", async () => {
    const author = await staffMember("ADMIN");
    const id = await article(author);
    const results = await Promise.all(
      ["A", "B", "C"].map((text) =>
        editPublishedArticle(author, id, {
          title: "Restablecer el PIN",
          category: "ACCESS",
          body: text,
          reason: `Cambio ${text}`,
        }),
      ),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    const numbers = await db.kbArticleVersion.findMany({
      where: { articleId: id },
      orderBy: { number: "asc" },
      select: { number: true },
    });
    expect(numbers.map((row) => row.number)).toEqual([1, 2, 3, 4]);
    expect(
      (await db.kbArticle.findUniqueOrThrow({ where: { id } })).versionCount,
    ).toBe(4);
  });

  it("the same title at once gets different keys", async () => {
    const author = await staffMember("ADMIN");
    const title = unique("Simultáneo");
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        createArticle(author, { title, category: "OTHER", body: "Texto" }),
      ),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    const keys = await db.kbArticle.findMany({
      where: { title },
      select: { key: true },
    });
    expect(new Set(keys.map((row) => row.key)).size).toBe(4);
  });

  it("publishing a draft twice with different texts never drops one in silence", async () => {
    const author = await staffMember("SUPPORT");
    const id = await article(author, { publish: false, body: "Base" });
    const revision = String(await revisionOf(id));
    const results = await Promise.all(
      ["Texto de A", "Texto de B"].map((body) =>
        publishDraft(author, id, {
          title: "Restablecer el PIN",
          category: "ACCESS",
          body,
          expectedRevision: revision,
        }),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, formError: CHANGED });
    expect(await db.kbArticleVersion.count({ where: { articleId: id } })).toBe(
      1,
    );
    const published = (await db.kbArticle.findUniqueOrThrow({ where: { id } }))
      .body;
    expect(
      await publishDraft(author, id, {
        title: "Restablecer el PIN",
        category: "ACCESS",
        body: published === "Texto de A" ? "Texto de B" : "Texto de A",
      }),
    ).toEqual({ ok: false, formError: CHANGED });
    expect(
      await publishDraft(author, id, {
        title: "Restablecer el PIN",
        category: "ACCESS",
        body: published,
      }),
    ).toMatchObject({ ok: true, repeated: true });
  });

  it("two saves of the same draft: one wins, the other is told", async () => {
    const author = await staffMember("ADMIN");
    const id = await article(author, { publish: false, body: "Base" });
    const revision = String(await revisionOf(id));
    const results = await Promise.all(
      ["Borrador A", "Borrador B"].map((body) =>
        saveDraft(author, id, {
          title: "Restablecer el PIN",
          category: "ACCESS",
          body,
          expectedRevision: revision,
        }),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, formError: CHANGED });
    expect(await revisionOf(id)).toBe(Number(revision) + 1);
  });

  it("linking the same article twice at once leaves one link", async () => {
    const support = await staffMember("SUPPORT");
    const { ticketId } = await ticket();
    const published = await article(support);
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        linkArticleToTicket(support, ticketId, published),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(4);
    expect(
      await db.supportTicketArticle.count({
        where: { ticketId, unlinkedAt: null },
      }),
    ).toBe(1);
  });
});

describe("the article body on screen", () => {
  it("is never injected as HTML", () => {
    for (const file of [
      "src/app/interno/conocimiento/article-ui.tsx",
      "src/app/interno/conocimiento/[id]/page.tsx",
    ]) {
      expect(readFileSync(file, "utf8")).not.toContain(
        "dangerouslySetInnerHTML",
      );
    }
  });
});
