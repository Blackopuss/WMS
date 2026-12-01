import "server-only";

import {
  searchCompaniesForStaff,
  searchDemosForStaff,
} from "@/platform/billing";
import { KB_CATEGORY_LABELS, searchArticles } from "@/platform/knowledge";
import { searchTicketsForStaff } from "@/platform/support";

import {
  assertValidConsoleSearchSources,
  type ConsoleSearchSource,
} from "./console";
import { documentNumberQuery } from "./numbers";

export const CONSOLE_COMPANY_LIMIT = 8;
export const CONSOLE_TICKET_LIMIT = 8;
export const CONSOLE_DEMO_LIMIT = 5;
export const CONSOLE_ARTICLE_LIMIT = 5;

const companies: ConsoleSearchSource = {
  kind: "console.companies",
  label: "Empresas",
  permission: "console.company.read",
  hint: "Nombre o identificador de la empresa",
  limit: CONSOLE_COMPANY_LIMIT,
  moreHref: (query) =>
    `/interno/empresas?q=${encodeURIComponent(query.words.join(" "))}`,
  search: (viewer, query, take) =>
    searchCompaniesForStaff(viewer.userId, query, take),
};

const tickets: ConsoleSearchSource = {
  kind: "console.tickets",
  label: "Tickets",
  permission: "console.ticket.read",
  hint: "Número de ticket (TK-0012) o asunto",
  limit: CONSOLE_TICKET_LIMIT,
  search: (viewer, query, take) =>
    searchTicketsForStaff(
      viewer.userId,
      { words: query.words, number: documentNumberQuery("TK", query.text) },
      take,
    ),
};

const demos: ConsoleSearchSource = {
  kind: "console.demos",
  label: "Demostraciones",
  permission: "console.demo.read",
  hint: "Nombre de la empresa de demostración",
  limit: CONSOLE_DEMO_LIMIT,
  search: (viewer, query, take) =>
    searchDemosForStaff(viewer.userId, query, take),
};

const articles: ConsoleSearchSource = {
  kind: "console.articles",
  label: "Artículos de la base de conocimiento",
  permission: "console.kb.read",
  hint: "Título, clave o texto del artículo",
  limit: CONSOLE_ARTICLE_LIMIT,
  moreHref: (query) =>
    `/interno/conocimiento?q=${encodeURIComponent(query.words.join(" "))}`,
  search: async (viewer, query, take) =>
    (await searchArticles(viewer.userId, query.words.join(" "), take)).map(
      (row) => ({
        id: row.id,
        title: row.title,
        detail: `${KB_CATEGORY_LABELS[row.category]} · ${row.key}`,
        href: `/interno/conocimiento/${encodeURIComponent(row.id)}`,
        exact: false,
      }),
    ),
};

export const consoleSearchSources: readonly ConsoleSearchSource[] = [
  companies,
  tickets,
  demos,
  articles,
];

assertValidConsoleSearchSources(consoleSearchSources);
