"use client";

import { Ellipsis, LogOut, Warehouse } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { OfflineNotice } from "../pwa";
import { ThemeToggle } from "../theme-toggle";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../ui/sheet";
import { NAV_ITEMS, isActive, type NavItem } from "./nav";
import {
  BellButton,
  NotificationSheet,
  useNotificationBell,
  type NotificationBellProps,
} from "./notification-bell";
import { SearchLink } from "./search-link";
import {
  OrganizationSwitcher,
  type ShellOrganization,
} from "./organization-switcher";

export type ShellUser = { name: string; email: string };
export type { BellNotice, NotificationBellProps } from "./notification-bell";
export type { ShellOrganization };

type SwitchAction = (id: string) => Promise<{ error: string }>;

/**
 * Application frame (BAS-13, PLT-04): sidebar on desktop, bottom bar on
 * mobile (4 sections + «Más»), skip link, landmarks, the active company
 * (PLT-11) and the signed-in user with «Cerrar sesión».
 */
export function AppShell({
  children,
  user,
  organization,
  organizations,
  allowedHrefs,
  signOutAction,
  switchOrganizationAction,
  facility = null,
  facilities = [],
  switchFacilityAction,
  notifications,
}: {
  /** The bell (WMS-39): unread count and its actions, from the layout. */
  notifications: NotificationBellProps;
  /** The warehouse the person works in (WMS-18), when there are several. */
  facility?: ShellOrganization | null;
  facilities?: ShellOrganization[];
  switchFacilityAction?: SwitchAction;
  children: React.ReactNode;
  user: ShellUser;
  organization: ShellOrganization;
  organizations: ShellOrganization[];
  /** Sections the person may open (USR-09); the server decides. */
  allowedHrefs: string[];
  signOutAction: () => Promise<void>;
  switchOrganizationAction: SwitchAction;
}) {
  const switcher = (
    <>
      <OrganizationSwitcher
        organization={organization}
        organizations={organizations}
        switchOrganizationAction={switchOrganizationAction}
      />
      {facility && facilities.length > 1 && switchFacilityAction && (
        <OrganizationSwitcher
          noun="warehouse"
          organization={facility}
          organizations={facilities}
          switchOrganizationAction={switchFacilityAction}
        />
      )}
    </>
  );
  const bell = useNotificationBell(notifications);
  const pathname = usePathname();
  const items = NAV_ITEMS.filter((item) => allowedHrefs.includes(item.href));
  // The bottom bar holds 4 sections; the rest go to «Más».
  const primary = items.filter((item) => item.mobile).slice(0, 4);
  const secondary = items.filter((item) => !primary.includes(item));
  const current = NAV_ITEMS.find((item) => isActive(pathname, item));
  // WMS-66: the layout adds «/buscar» when the person may search something.
  const canSearch = allowedHrefs.includes("/buscar");
  const searching = pathname === "/buscar";

  return (
    <div className="flex min-h-dvh w-full">
      <a
        href="#contenido"
        className="sr-only z-50 rounded-lg bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>

      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r bg-sidebar md:flex print:hidden">
        <Brand />
        <div className="-mt-2 px-3 pb-2">
          {switcher}
          {canSearch && <SearchLink active={searching} />}
        </div>
        <nav
          aria-label="Principal"
          className="min-h-0 flex-1 overflow-y-auto px-3 pb-4"
        >
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.href}>
                <SidebarLink item={item} active={isActive(pathname, item)} />
              </li>
            ))}
          </ul>
        </nav>
        <div className="space-y-2 border-t px-3 py-3">
          <div className="px-1">
            <ThemeToggle showLabel />
          </div>
          <UserBlock user={user} signOutAction={signOutAction} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-md md:hidden print:hidden">
          <Warehouse
            aria-hidden="true"
            className="size-5 shrink-0 text-primary"
          />
          <span className="min-w-0 truncate font-semibold">
            {current?.label ?? titleOf(pathname)}
          </span>
          {canSearch && (
            <SearchLink active={searching} compact className="ml-auto" />
          )}
          <BellButton
            bell={bell}
            className={canSearch ? "-mr-2" : "-mr-2 ml-auto"}
          />
          {/* The theme switch lives in «Más» on the phone (WMS-86): with
              «Buscar» and «Avisos» it left no room for the section's name. */}
        </header>
        {/* Desktop: only the bell, top right; its list opens from the
            right side, right under it (fundador, 2026-11-25). */}
        <div className="hidden h-14 items-center justify-end px-4 md:-mb-6 md:flex lg:px-6 print:hidden">
          <BellButton bell={bell} />
        </div>
        <OfflineNotice />

        <main
          id="contenido"
          tabIndex={-1}
          className="flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] outline-none md:pb-0 print:pb-0"
        >
          {children}
        </main>
      </div>

      <NotificationSheet bell={bell} openAction={notifications.openAction} />

      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden print:hidden"
      >
        {/* As many columns as buttons (ADR 0080): with three sections and
            «Más» they spread across the bar instead of leaning left. */}
        <ul className="flex">
          {primary.map((item) => (
            <li key={item.href} className="min-w-0 flex-1">
              <BottomLink item={item} active={isActive(pathname, item)} />
            </li>
          ))}
          <li className="min-w-0 flex-1">
            <MoreMenu
              switcher={switcher}
              user={user}
              signOutAction={signOutAction}
              items={secondary}
              active={secondary.some((item) => isActive(pathname, item))}
              pathname={pathname}
            />
          </li>
        </ul>
      </nav>
    </div>
  );
}

/** Header title on the phone for screens outside the menu. */
const OTHER_TITLES: [string, string][] = [
  ["/avisos", "Avisos"],
  ["/buscar", "Buscar"],
  ["/aprobaciones", "Aprobaciones"],
  ["/procesos", "Procesos"],
];

function titleOf(pathname: string): string {
  const found = OTHER_TITLES.find(
    ([href]) => pathname === href || pathname.startsWith(`${href}/`),
  );
  return found?.[1] ?? "WARESYS";
}

function Brand() {
  return (
    <Link
      href="/inicio"
      className="m-3 flex h-12 items-center gap-2.5 rounded-lg px-3 font-semibold tracking-tight focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
        <Warehouse aria-hidden="true" className="size-4.5" />
      </span>
      WARESYS
    </Link>
  );
}

function SidebarLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  // The active section is a CSS state (ADR 0080): the sidebar is on every
  // screen and no longer loads motion for it.
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground motion-reduce:transition-none"
    >
      <Icon aria-hidden="true" className="size-4.5" />
      <span>{item.label}</span>
    </Link>
  );
}

const bottomItemClass =
  "flex h-16 w-full flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset aria-[current=page]:text-primary data-[active=true]:text-primary";

function BottomLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={bottomItemClass}
    >
      <Icon aria-hidden="true" className="size-5" />
      {item.label}
    </Link>
  );
}

function MoreMenu({
  switcher,
  user,
  signOutAction,
  items,
  active,
  pathname,
}: {
  switcher: React.ReactNode;
  user: ShellUser;
  signOutAction: () => Promise<void>;
  items: NavItem[];
  active: boolean;
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className={bottomItemClass} data-active={active}>
        <Ellipsis aria-hidden="true" className="size-5" />
        Más
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <SheetHeader>
          <SheetTitle>Más opciones</SheetTitle>
          <SheetDescription className="sr-only">
            Otras secciones de la aplicación
          </SheetDescription>
        </SheetHeader>
        <nav aria-label="Más opciones" className="px-4">
          <ul className="space-y-1">
            {items.map((item) => {
              const Icon = item.icon;
              const current = isActive(pathname, item);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    aria-current={current ? "page" : undefined}
                    className="flex h-12 items-center gap-3 rounded-lg px-3 font-medium transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
                  >
                    <Icon aria-hidden="true" className="size-5" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="mx-4 space-y-1 border-t pt-3">
          <div className="px-1">
            <ThemeToggle showLabel />
          </div>
          {switcher}
          <UserBlock user={user} signOutAction={signOutAction} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

function UserBlock({
  user,
  signOutAction,
}: {
  user: ShellUser;
  signOutAction: () => Promise<void>;
}) {
  const initial = user.name.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-3 rounded-lg px-1 py-1">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground"
        >
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
      </div>
      <form action={signOutAction}>
        {/* Visible text, not an icon alone (KISS rules of the screen). */}
        <button
          type="submit"
          className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 md:h-10"
        >
          <LogOut aria-hidden="true" className="size-4.5" />
          Cerrar sesión
        </button>
      </form>
    </div>
  );
}
