import { ChevronRight, FlaskConical, Plus } from "lucide-react";
import Link from "next/link";

import { EmptyState, PageContainer, PageHeader } from "@/components/states";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib";
import { listDemoCompanies } from "@/platform/billing";
import { requireStaff } from "@/platform/staff";

import { demoStatusText } from "./status";

const DEMO_LIST_LIMIT = 50;

/** Demonstration companies (WMS-44, ADR 0089), newest first. */
export default async function DemostracionesPage() {
  const staff = await requireStaff("console.demo.read");
  const demos = await listDemoCompanies(staff.userId, DEMO_LIST_LIMIT);
  const now = new Date();

  return (
    <PageContainer>
      <title>Demostraciones · Consola interna</title>
      <PageHeader
        title="Demostraciones"
        actions={
          staff.can("console.demo.create") ? (
            <Button asChild>
              <Link href="/interno/demostraciones/nueva">
                <Plus aria-hidden="true" data-icon="inline-start" />
                Crear empresa de demostración
              </Link>
            </Button>
          ) : undefined
        }
      />
      {demos.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="Sin demostraciones"
          description="Aquí aparecen las empresas de demostración que crea el equipo."
        />
      ) : (
        <section
          aria-label="Demostraciones"
          className="rounded-xl border bg-card"
        >
          <ul className="divide-y">
            {demos.map((demo) => (
              <li key={demo.organizationId}>
                <Link
                  href={`/interno/demostraciones/${demo.organizationId}`}
                  className="flex min-h-11 items-center gap-3 p-4 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{demo.name}</span>
                    <span className="block text-sm [overflow-wrap:anywhere] text-muted-foreground">
                      {demoStatusText(demo, now)} · {demo.ownerEmail} · desde el{" "}
                      {formatDate(demo.createdAt)}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-5 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {demos.length >= DEMO_LIST_LIMIT && (
        <p className="text-sm text-muted-foreground">
          Se muestran las {DEMO_LIST_LIMIT} más recientes.
        </p>
      )}
    </PageContainer>
  );
}
