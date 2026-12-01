// Public API of platform/search: the global search (WMS-66, ADR 0081).
// The platform runs the sources; each module declares its own and the
// registry lists them.
export { searchByNumber, searchIdPath } from "./by-number";
export {
  DOCUMENT_NUMBER_WIDTH,
  documentNumber,
  documentNumberQuery,
} from "./numbers";
export { assertValidConsoleSearchSources, runConsoleSearch } from "./console";
export type { ConsoleSearchSource, ConsoleSearchViewer } from "./console";
export {
  CONSOLE_COMPANY_LIMIT,
  CONSOLE_DEMO_LIMIT,
  CONSOLE_TICKET_LIMIT,
  consoleSearchSources,
} from "./console-sources";
export { runGlobalSearch, searchQueryOf } from "./run";
export type { SearchGroup, SearchResult } from "./run";
export { SEARCH_LIMIT_MAX, assertValidSearchSources } from "./sources";
export type {
  SearchActor,
  SearchHit,
  SearchQuery,
  SearchSource,
} from "./sources";
