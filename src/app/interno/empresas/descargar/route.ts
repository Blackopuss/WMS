import type { NextRequest } from "next/server";

import { moduleRegistry } from "@/modules/registry";
import {
  exportCompaniesForStaff,
  isCompanySort,
  isCompanyState,
} from "@/platform/billing";
import { buildCsv } from "@/platform/files";
import { requireStaff } from "@/platform/staff";

function notFoundResponse() {
  return new Response("No encontramos esta página.", {
    status: 404,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
    },
  });
}

export async function GET(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return notFoundResponse();
  }
  const staff = await requireStaff("console.company.export");
  const query = request.nextUrl.searchParams;
  const state = query.get("estado");
  const sort = query.get("orden");
  const moduleId = query.get("modulo");
  const result = await exportCompaniesForStaff(staff.userId, {
    search: (query.get("q") ?? "").slice(0, 120),
    state: isCompanyState(state) ? state : null,
    sort: isCompanySort(sort) ? sort : null,
    module: moduleId && moduleRegistry.has(moduleId) ? moduleId : null,
  });
  if (!result.ok) return notFoundResponse();
  const day = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(buildCsv(result.table)), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="empresas-${day}.csv"`,
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
    },
  });
}
