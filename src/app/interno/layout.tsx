import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { STAFF_ROLE_LABELS, requireStaff } from "@/platform/staff";
import { countTicketsAwaitingStaff } from "@/platform/support";
import { ConsoleNav, type ConsoleNavItem } from "./console-nav";
export const metadata: Metadata = {
  robots: { index: false },
};
export default async function InternoLayout({
  children,
}: LayoutProps<"/interno">) {
  const staff = await requireStaff("console.dashboard.read");
  const awaiting = staff.can("console.ticket.read")
    ? await countTicketsAwaitingStaff(staff.userId)
    : null;
  const items: ConsoleNavItem[] = [
    { href: "/interno", label: "Inicio", icon: "home" as const },
    { href: "/interno/buscar", label: "Buscar", icon: "search" as const },
    ...(staff.can("console.company.read")
      ? [
          {
            href: "/interno/empresas",
            label: "Empresas",
            icon: "companies" as const,
          },
        ]
      : []),
    ...(staff.can("console.ticket.read")
      ? [
          {
            href: "/interno/soporte",
            label: "Soporte",
            icon: "tickets" as const,
            count: awaiting ?? 0,
            countLabel:
              awaiting === 1
                ? "ticket espera respuesta"
                : "tickets esperan respuesta",
          },
        ]
      : []),
    ...(staff.can("console.kb.read")
      ? [
          {
            href: "/interno/conocimiento",
            label: "Conocimiento",
            icon: "knowledge" as const,
          },
        ]
      : []),
    ...(staff.can("console.sla.read")
      ? [
          {
            href: "/interno/soporte/sla",
            label: "SLA",
            icon: "sla" as const,
          },
        ]
      : []),
    ...(staff.can("console.demo.read")
      ? [
          {
            href: "/interno/demostraciones",
            label: "Demostraciones",
            icon: "demos" as const,
          },
        ]
      : []),
    ...(staff.can("console.health.read")
      ? [
          {
            href: "/interno/monitoreo",
            label: "Monitoreo",
            icon: "monitoring" as const,
          },
        ]
      : []),
    ...(staff.can("console.audit.read")
      ? [
          {
            href: "/interno/bitacora",
            label: "Bitácora",
            icon: "audit" as const,
          },
        ]
      : []),
    ...(staff.can("console.staff.read")
      ? [
          {
            href: "/interno/personal",
            label: "Personal",
            icon: "staff" as const,
          },
        ]
      : []),
  ];
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <aside className="border-b bg-card lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex h-14 items-center gap-2 px-4">
          <Link
            href="/interno"
            className="flex min-h-11 items-center gap-2 rounded-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ShieldCheck aria-hidden="true" className="size-5 text-primary" />
            Consola interna
          </Link>
          <ThemeToggle className="ml-auto lg:hidden" />
        </div>
        <div className="px-2 pb-2 lg:flex-1 lg:overflow-y-auto">
          <ConsoleNav items={items} />
        </div>
        <div className="hidden items-center gap-2 border-t p-4 lg:flex">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{staff.name}</p>
            <p className="text-sm text-muted-foreground">
              {STAFF_ROLE_LABELS[staff.role]}
            </p>
          </div>
          <ThemeToggle />
        </div>
      </aside>
      <main id="contenido" className="min-w-0 flex-1">
        {children}
      </main>
    </div>
  );
}
