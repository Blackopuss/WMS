import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { newId } from "@/lib";
import { moduleRegistry } from "@/modules/registry";
import {
  createDemoCompany,
  listCompaniesForStaff,
  searchCompaniesForStaff,
  searchDemosForStaff,
} from "@/platform/billing";
import {
  assertValidConsoleSearchSources,
  consoleSearchSources,
  runConsoleSearch,
  type ConsoleSearchSource,
} from "@/platform/search";
import { createArticle } from "@/platform/knowledge";
import {
  createSupportTicket,
  searchTicketsForStaff,
  type SupportActor,
} from "@/platform/support";
import { createOrganization } from "@/platform/tenancy";
import { db } from "@/server";

vi.hoisted(() => {
  process.env.WMS_QUERY_EVENTS = "1";
});

type StaffRole = "ADMIN" | "SUPPORT" | "BILLING" | "VIEWER";

const stamp = Date.now().toString(36);
let counter = 0;
const companies: string[] = [];
const staff = {} as Record<StaffRole, string>;
let outsider = "";

async function newUser(name: string, email?: string) {
  counter += 1;
  const user = await db.user.create({
    data: {
      id: newId(),
      name,
      email: email ?? `consola.${counter}.${stamp}@example.test`,
      emailVerified: true,
    },
  });
  return user.id;
}

async function newCompany(name: string, ownerEmail?: string) {
  const owner = await newUser("Titular", ownerEmail);
  const created = await createOrganization(owner, { name, timeZone: "" });
  if (!created.ok) throw new Error("company setup failed");
  companies.push(created.organizationId);
  return { organizationId: created.organizationId, userId: owner };
}

async function openTicket(actor: SupportActor, subject: string) {
  const created = await createSupportTicket(actor, {
    subject,
    category: "OTHER",
    priority: "P3",
    body: "Detalle del problema.",
  });
  if (!created.ok) throw new Error(JSON.stringify(created));
  return created.ticketId;
}

function hitsOf(
  result: Awaited<ReturnType<typeof runConsoleSearch>>,
  kind: string,
) {
  return result.groups.find((group) => group.kind === kind)?.hits ?? [];
}

const search = (role: StaffRole, text: string) =>
  runConsoleSearch(staff[role], text, consoleSearchSources);

let alpha: SupportActor;
let beta: SupportActor;
let alphaTicket = "";
let betaTicket = "";
let demoId = "";
let publishedArticle = "";
const alphaEmail = `titular.alfa.${stamp}@example.test`;

beforeAll(async () => {
  for (const role of ["ADMIN", "SUPPORT", "BILLING", "VIEWER"] as const) {
    staff[role] = await newUser(`Personal ${role}`);
    await db.platformStaff.create({ data: { userId: staff[role], role } });
  }
  outsider = await newUser("Sin consola");
  alpha = await newCompany(`Alfa Consola ${stamp}`, alphaEmail);
  beta = await newCompany(`Beta Consola ${stamp}`);
  alphaTicket = await openTicket(alpha, `Etiqueta rota ${stamp}`);
  betaTicket = await openTicket(beta, `Recepción lenta ${stamp}`);
  const demoOwner = await newUser("Demo");
  const demoEmail = (
    await db.user.findUniqueOrThrow({
      where: { id: demoOwner },
      select: { email: true },
    })
  ).email;
  const demo = await createDemoCompany(
    moduleRegistry,
    staff.ADMIN,
    { email: demoEmail, name: `Gamma Consola ${stamp}`, dataset: "generic" },
    { datasets: ["generic"] },
  );
  if (!demo.ok) throw new Error(JSON.stringify(demo));
  demoId = demo.organizationId;
  companies.push(demoId);
  const published = await createArticle(staff.ADMIN, {
    title: `Consola artículo ${stamp}`,
    category: "ACCESS",
    body: "Pasos para restablecer el acceso.",
    publish: true,
  });
  if (!published.ok) throw new Error(JSON.stringify(published));
  publishedArticle = published.articleId;
  const draft = await createArticle(staff.ADMIN, {
    title: `Consola borrador ${stamp}`,
    category: "ACCESS",
    body: "Todavía sin publicar.",
    publish: false,
  });
  if (!draft.ok) throw new Error(JSON.stringify(draft));
}, 60_000);

afterAll(async () => {
  await db.job.deleteMany({ where: { organizationId: { in: companies } } });
  await db.$disconnect();
});

describe("console search by staff role (WMS-111, ADR 0102)", () => {
  it("each role searches only the groups of the screens it may open", async () => {
    const expected: Record<StaffRole, string[]> = {
      ADMIN: [
        "Empresas",
        "Tickets",
        "Demostraciones",
        "Artículos de la base de conocimiento",
      ],
      SUPPORT: ["Empresas", "Tickets", "Artículos de la base de conocimiento"],
      BILLING: [
        "Empresas",
        "Demostraciones",
        "Artículos de la base de conocimiento",
      ],
      VIEWER: ["Empresas", "Artículos de la base de conocimiento"],
    };
    for (const role of Object.keys(expected) as StaffRole[]) {
      const empty = await search(role, "");
      expect(
        empty.searchable.map((each) => each.label),
        role,
      ).toEqual(expected[role]);
      const found = await search(role, `Consola ${stamp}`);
      const kinds = found.groups.map((group) => group.label);
      for (const label of kinds) expect(expected[role]).toContain(label);
    }
    expect(
      hitsOf(await search("SUPPORT", "TK-"), "console.tickets").length,
    ).toBeGreaterThan(0);
    expect(await search("BILLING", "TK-0001")).toMatchObject({ groups: [] });
    expect(await search("VIEWER", "TK-0001")).toMatchObject({ groups: [] });
    expect(
      hitsOf(
        await search("SUPPORT", `Gamma Consola ${stamp}`),
        "console.demos",
      ),
    ).toEqual([]);
  });

  it("someone who is not staff gets nothing and leaves a denial", async () => {
    const before = await db.platformAuditEvent.count({
      where: { actorUserId: outsider, outcome: "DENIED" },
    });
    expect(
      await runConsoleSearch(
        outsider,
        `Alfa Consola ${stamp}`,
        consoleSearchSources,
      ),
    ).toEqual({ query: "", groups: [], searchable: [], open: null });
    const events = await db.platformAuditEvent.findMany({
      where: { actorUserId: outsider, outcome: "DENIED" },
      select: { metadata: true },
    });
    expect(events.length).toBe(before + 1);
    expect(JSON.stringify(events)).not.toContain("Alfa");
  });

  it("a disabled staff member gets nothing", async () => {
    const gone = await newUser("Personal dado de baja");
    await db.platformStaff.create({
      data: { userId: gone, role: "ADMIN", disabledAt: new Date() },
    });
    expect(
      (
        await runConsoleSearch(
          gone,
          `Alfa Consola ${stamp}`,
          consoleSearchSources,
        )
      ).groups,
    ).toEqual([]);
  });

  it("leaves no trace of the text in the platform log", async () => {
    const before = await db.platformAuditEvent.count();
    await search("ADMIN", alphaEmail);
    expect(await db.platformAuditEvent.count()).toBe(before);
  });
});

describe("companies", () => {
  it("finds a company by its name, word by word", async () => {
    const hits = hitsOf(
      await search("VIEWER", `consola alfa ${stamp}`),
      "console.companies",
    );
    expect(hits.map((hit) => hit.id)).toEqual([alpha.organizationId]);
    expect(hits[0]!.href).toBe(`/interno/empresas/${alpha.organizationId}`);
    expect(hits[0]!.detail).toBeNull();
  });

  it("the owner's email is searched and shown only with contact.read", async () => {
    for (const role of ["ADMIN", "BILLING"] as const) {
      const result = await search(role, alphaEmail);
      const hits = hitsOf(result, "console.companies");
      expect(
        hits.map((hit) => hit.id),
        role,
      ).toEqual([alpha.organizationId]);
      expect(hits[0]!.detail).toContain(alphaEmail);
      expect(result.open).toBe(`/interno/empresas/${alpha.organizationId}`);
    }
    for (const role of ["SUPPORT", "VIEWER"] as const) {
      const result = await search(role, alphaEmail);
      expect(result.groups, role).toEqual([]);
      const byName = hitsOf(
        await search(role, `Alfa Consola ${stamp}`),
        "console.companies",
      );
      expect(byName[0]!.detail, role).toBeNull();
      expect(JSON.stringify(byName)).not.toContain(alphaEmail);
    }
  });

  it("«Ver todos» opens a list that searches the same words", async () => {
    const result = await search("VIEWER", `consola alfa ${stamp}`);
    const group = result.groups.find(
      (each) => each.kind === "console.companies",
    );
    expect(group?.hits.map((hit) => hit.id)).toEqual([alpha.organizationId]);
    const listed = await listCompaniesForStaff(staff.VIEWER, {
      search: `consola alfa ${stamp}`,
    });
    expect(listed.rows.map((row) => row.id)).toEqual([alpha.organizationId]);
  });

  it("an exact id or exact name opens the company", async () => {
    expect((await search("VIEWER", alpha.organizationId)).open).toBe(
      `/interno/empresas/${alpha.organizationId}`,
    );
    expect((await search("VIEWER", `ALFA CONSOLA ${stamp}`)).open).toBe(
      `/interno/empresas/${alpha.organizationId}`,
    );
    expect((await search("VIEWER", `Consola ${stamp}`)).open).toBeNull();
  });

  it("marks a demonstration among the companies", async () => {
    const hits = hitsOf(
      await search("VIEWER", `Gamma Consola ${stamp}`),
      "console.companies",
    );
    expect(hits[0]!.detail).toBe("Demostración");
  });

  it("%, _ and \\ are text, not wildcards", async () => {
    for (const text of ["%", "_", "\\", `Alfa%${stamp}`, `Alfa_Consola`]) {
      expect(
        hitsOf(await search("ADMIN", text), "console.companies").filter((hit) =>
          companies.includes(hit.id),
        ),
        text,
      ).toEqual([]);
    }
  });
});

describe("tickets", () => {
  it("the same number in two companies lists each one with its company", async () => {
    const result = await search("SUPPORT", "TK-0001");
    const hits = hitsOf(result, "console.tickets");
    const ids = hits.map((hit) => hit.id);
    expect(ids).toContain(alphaTicket);
    expect(ids).toContain(betaTicket);
    const alphaHit = hits.find((hit) => hit.id === alphaTicket)!;
    expect(alphaHit.title).toBe(`TK-0001 · Etiqueta rota ${stamp}`);
    expect(alphaHit.detail).toBe(`Alfa Consola ${stamp} · Abierto`);
    expect(alphaHit.href).toBe(`/interno/soporte/${alphaTicket}`);
    expect(alphaHit.exact).toBe(true);
    expect(result.open).toBeNull();
  });

  it("an incomplete number lists the tickets that start with it", async () => {
    for (const text of ["tk 1", "TK-000", "tk"]) {
      expect(
        hitsOf(await search("ADMIN", text), "console.tickets").length,
        text,
      ).toBeGreaterThan(0);
    }
    expect(hitsOf(await search("ADMIN", "TK-9999"), "console.tickets")).toEqual(
      [],
    );
  });

  it("finds a ticket by its subject and opens it when it is the only one", async () => {
    const result = await search("SUPPORT", `recepción lenta ${stamp}`);
    expect(hitsOf(result, "console.tickets").map((hit) => hit.id)).toEqual([
      betaTicket,
    ]);
    expect(result.open).toBeNull();
  });

  it("does not search subjects with fewer than three characters", async () => {
    expect(hitsOf(await search("SUPPORT", "Et"), "console.tickets")).toEqual(
      [],
    );
    expect(
      hitsOf(await search("SUPPORT", `Eti ${stamp}`), "console.tickets").map(
        (hit) => hit.id,
      ),
    ).toEqual([alphaTicket]);
  });

  it("the subject is not a wildcard pattern either", async () => {
    expect(
      hitsOf(await search("SUPPORT", `Etiqueta%${stamp}`), "console.tickets"),
    ).toEqual([]);
  });
});

describe("demonstrations", () => {
  it("finds a demonstration by its name for those who read demos", async () => {
    for (const role of ["ADMIN", "BILLING"] as const) {
      const hits = hitsOf(
        await search(role, `Gamma ${stamp}`),
        "console.demos",
      );
      expect(
        hits.map((hit) => hit.id),
        role,
      ).toEqual([demoId]);
      expect(hits[0]!.href).toBe(`/interno/demostraciones/${demoId}`);
      expect(hits[0]!.detail).toBe("Preparando");
    }
  });
});

describe("the area services check the staff permission themselves", () => {
  it("return nothing to a role without the permission of their screen", async () => {
    const text = { text: `Gamma Consola ${stamp}`, words: ["Gamma", stamp] };
    expect(await searchDemosForStaff(staff.SUPPORT, text, 5)).toEqual([]);
    expect(await searchDemosForStaff(staff.VIEWER, text, 5)).toEqual([]);
    expect(
      await searchTicketsForStaff(
        staff.BILLING,
        { words: ["Etiqueta"], number: null },
        5,
      ),
    ).toEqual([]);
    expect(await searchCompaniesForStaff(outsider, text, 5)).toEqual([]);
    expect(
      await searchCompaniesForStaff(
        staff.SUPPORT,
        { text: alphaEmail, words: [alphaEmail] },
        5,
      ),
    ).toEqual([]);
    expect(
      (await searchDemosForStaff(staff.BILLING, text, 5)).map((hit) => hit.id),
    ).toEqual([demoId]);
  });
});

describe("the contract", () => {
  it("refuses a source that writes, repeats or has a bad limit", () => {
    const base = consoleSearchSources[0]!;
    const bad: ConsoleSearchSource[] = [
      { ...base, permission: "console.plan.manage" },
      { ...base, kind: "consola.mal" },
      { ...base, limit: 0 },
      { ...base, limit: 21 },
    ];
    for (const source of bad) {
      expect(() => assertValidConsoleSearchSources([source])).toThrow();
    }
    expect(() => assertValidConsoleSearchSources([base, base])).toThrow();
    expect(() =>
      assertValidConsoleSearchSources(consoleSearchSources),
    ).not.toThrow();
  });
});

describe("cost", () => {
  it("finds only published articles, for every staff role, and opens none by itself", async () => {
    for (const role of ["ADMIN", "SUPPORT", "BILLING", "VIEWER"] as const) {
      const result = await search(role, `Consola artículo ${stamp}`);
      expect(
        hitsOf(result, "console.articles").map((hit) => hit.id),
        role,
      ).toEqual([publishedArticle]);
      expect(result.open, role).toBeNull();
    }
    expect(
      hitsOf(
        await search("ADMIN", `Consola borrador ${stamp}`),
        "console.articles",
      ),
    ).toEqual([]);
    expect(
      (
        await runConsoleSearch(
          outsider,
          `Consola artículo ${stamp}`,
          consoleSearchSources,
        )
      ).groups,
    ).toEqual([]);
  });

  it("reads the database a fixed number of times, whatever is typed", async () => {
    let counting = false;
    let count = 0;
    (db as unknown as { $on(event: "query", listener: () => void): void }).$on(
      "query",
      () => {
        if (counting) count++;
      },
    );
    const measured: Record<string, number> = {};
    for (const text of [
      `Alfa Consola ${stamp}`,
      "uno dos tres cuatro cinco seis",
      "TK-0001",
      "TK-00",
      alpha.organizationId,
      alphaEmail,
    ]) {
      count = 0;
      counting = true;
      await search("ADMIN", text);
      counting = false;
      measured[text] = count;
    }
    for (const [text, queries] of Object.entries(measured)) {
      expect(queries, text).toBeGreaterThan(0);
      expect(queries, text).toBeLessThanOrEqual(
        text.startsWith("TK-") ? 15 : 13,
      );
    }
  });
});
