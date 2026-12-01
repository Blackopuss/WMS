"use client";
import {
  BookOpen,
  Activity,
  Building2,
  FlaskConical,
  LayoutDashboard,
  LifeBuoy,
  ScrollText,
  Search,
  Timer,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";
export type ConsoleNavItem = {
  href: string;
  label: string;
  count?: number;
  countLabel?: string;
  icon:
    | "home"
    | "search"
    | "companies"
    | "tickets"
    | "sla"
    | "knowledge"
    | "demos"
    | "monitoring"
    | "audit"
    | "staff";
};
const ICONS: Record<ConsoleNavItem["icon"], LucideIcon> = {
  home: LayoutDashboard,
  search: Search,
  companies: Building2,
  tickets: LifeBuoy,
  knowledge: BookOpen,
  sla: Timer,
  demos: FlaskConical,
  monitoring: Activity,
  audit: ScrollText,
  staff: Users,
};
function matches(pathname: string, href: string): boolean {
  return href === "/interno"
    ? pathname === "/interno"
    : pathname === href || pathname.startsWith(`${href}/`);
}
function isCurrent(
  pathname: string,
  href: string,
  items: ConsoleNavItem[],
): boolean {
  return (
    matches(pathname, href) &&
    !items.some(
      (other) =>
        other.href.length > href.length && matches(pathname, other.href),
    )
  );
}
export function ConsoleNav({ items }: { items: ConsoleNavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Consola">
      <ul className="flex flex-wrap gap-1 lg:flex-col lg:flex-nowrap">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const current = isCurrent(pathname, item.href, items);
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
                {item.count ? (
                  <span className="ml-auto inline-flex min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
                    {item.count > 99 ? "99+" : item.count}
                    <span className="sr-only"> {item.countLabel}</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
