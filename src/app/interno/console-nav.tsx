"use client";

import {
  Building2,
  FlaskConical,
  LayoutDashboard,
  ScrollText,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "cn";

/** Sections of the console; the server decides which ones arrive here. */
export type ConsoleNavItem = {
  href: string;
  label: string;
  icon: "home" | "companies" | "demos" | "audit" | "staff";
};

const ICONS: Record<ConsoleNavItem["icon"], LucideIcon> = {
  home: LayoutDashboard,
  companies: Building2,
  demos: FlaskConical,
  audit: ScrollText,
  staff: Users,
};

function isCurrent(pathname: string, href: string): boolean {
  return href === "/interno"
    ? pathname === "/interno"
    : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Navigation of the internal console (WMS-105): a sidebar on wide screens
 * and a row of links that wraps on a phone (no horizontal scroll). It only
 * mirrors what the server already allowed; every page checks again.
 */
export function ConsoleNav({ items }: { items: ConsoleNavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Consola">
      <ul className="flex flex-wrap gap-1 lg:flex-col lg:flex-nowrap">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const current = isCurrent(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  current
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
