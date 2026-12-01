import "server-only";

import {
  assertStaffPermission,
  isStaffPermission,
  staffRoleCan,
  type StaffPermission,
  type StaffRole,
} from "@/platform/staff";

import { collectSearch, searchQueryOf, type SearchResult } from "./run";
import { SEARCH_LIMIT_MAX, type SearchHit, type SearchQuery } from "./sources";

export type ConsoleSearchViewer = {
  userId: string;
  role: StaffRole;
  can(permission: StaffPermission): boolean;
};

export type ConsoleSearchSource = {
  kind: string;
  label: string;
  permission: StaffPermission;
  hint: string;
  limit: number;
  moreHref?: (query: SearchQuery) => string;
  search(
    viewer: ConsoleSearchViewer,
    query: SearchQuery,
    take: number,
  ): Promise<SearchHit[]>;
};

const READ_PERMISSION = /^console\.[a-z_.]+\.read$/;

export function assertValidConsoleSearchSources(
  sources: readonly ConsoleSearchSource[],
): void {
  const kinds = new Set<string>();
  for (const source of sources) {
    if (!/^console\.[a-z_]+$/.test(source.kind)) {
      throw new Error(
        `Fuente de la consola con clave inválida: ${source.kind}`,
      );
    }
    if (kinds.has(source.kind)) {
      throw new Error(`Fuente de la consola repetida: ${source.kind}`);
    }
    kinds.add(source.kind);
    if (!isStaffPermission(source.permission)) {
      throw new Error(`Permiso desconocido en ${source.kind}`);
    }
    if (!READ_PERMISSION.test(source.permission)) {
      throw new Error(`La búsqueda ${source.kind} pide un permiso que escribe`);
    }
    if (
      !Number.isInteger(source.limit) ||
      source.limit < 1 ||
      source.limit > SEARCH_LIMIT_MAX
    ) {
      throw new Error(`Tope inválido en ${source.kind}`);
    }
  }
}

const EMPTY: SearchResult = {
  query: "",
  groups: [],
  searchable: [],
  open: null,
};

export async function runConsoleSearch(
  viewerUserId: string,
  value: unknown,
  sources: readonly ConsoleSearchSource[],
): Promise<SearchResult> {
  const member = await assertStaffPermission(
    viewerUserId,
    "console.dashboard.read",
    { action: "console.search" },
  );
  if (!member) return EMPTY;
  const viewer: ConsoleSearchViewer = {
    userId: member.userId,
    role: member.role,
    can: (permission) => staffRoleCan(member.role, permission),
  };
  const allowed = sources.filter((source) => viewer.can(source.permission));
  const query = searchQueryOf(value);
  const searchable = allowed.map((source) => ({
    label: source.label,
    hint: source.hint,
  }));
  return collectSearch(allowed, query, searchable, (source, take) =>
    source.search(viewer, query, take),
  );
}
