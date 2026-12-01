import "server-only";

import {
  searchCompaniesForStaff,
  searchDemosForStaff,
} from "@/platform/billing";
import { searchTicketsForStaff } from "@/platform/support";

import {
  assertValidConsoleSearchSources,
  type ConsoleSearchSource,
} from "./console";
import { documentNumberQuery } from "./numbers";

export const CONSOLE_COMPANY_LIMIT = 8;
export const CONSOLE_TICKET_LIMIT = 8;
export const CONSOLE_DEMO_LIMIT = 5;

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

export const consoleSearchSources: readonly ConsoleSearchSource[] = [
  companies,
  tickets,
  demos,
];

assertValidConsoleSearchSources(consoleSearchSources);
