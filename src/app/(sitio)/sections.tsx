import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "cn";

import { Button } from "@/components/ui/button";

/** Building blocks shared by the public pages. */

export function Section({
  className,
  children,
  id,
}: {
  className?: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className={cn("scroll-mt-20 py-16 sm:py-20", className)}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">{children}</div>
    </section>
  );
}

/**
 * A section of running text: its title on the left, what it says on the
 * right. One column on phones.
 */
export function Spread({
  title,
  intro,
  children,
  id,
  className,
}: {
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <Section id={id} className={className}>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[4fr_8fr]">
        <div>
          <h2 className="text-3xl leading-[1.05] font-bold tracking-tight text-balance sm:text-4xl">
            {title}
          </h2>
          {intro && (
            <p className="mt-4 max-w-md text-pretty text-muted-foreground">
              {intro}
            </p>
          )}
        </div>
        <div>{children}</div>
      </div>
    </Section>
  );
}

/** Centered title of a section of cards. */
export function SectionTitle({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <h2 className="text-3xl leading-[1.05] font-bold tracking-tight text-balance sm:text-4xl">
        {title}
      </h2>
      {children && (
        <p className="mt-4 text-lg text-pretty text-muted-foreground">
          {children}
        </p>
      )}
    </div>
  );
}

/** Classes of a card of the public pages. */
export const CARD_CLASS = "rounded-2xl border bg-card p-6 shadow-sm";

/** The icon of a card, in its tile. */
export function IconTile({
  icon: Icon,
  strong = false,
}: {
  icon: LucideIcon;
  /** Filled with the action color: for the few cards that sell something. */
  strong?: boolean;
}) {
  return (
    <span
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-xl",
        strong
          ? "bg-primary text-primary-foreground"
          : "bg-accent text-accent-foreground",
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </span>
  );
}

/** Title block at the top of an inner page. */
export function PageHero({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="border-b">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <h1 className="max-w-4xl text-4xl leading-[1.02] font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
          {title}
        </h1>
        {children && (
          <div className="mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">
            {children}
          </div>
        )}
      </div>
    </section>
  );
}

/** Closing call to action of every marketing page. */
export function CtaBand() {
  return (
    <section className="bg-foreground text-background">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
        <h2 className="max-w-2xl text-3xl leading-[1.05] font-bold tracking-tight text-balance sm:text-4xl">
          Crea tu cuenta, sube tu catálogo y registra tu primera entrada.
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            asChild
            size="lg"
            className="bg-background text-foreground hover:bg-background/90"
          >
            <Link href="/registro">Crear cuenta</Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="ghost"
            className="text-background ring-1 ring-background/50 hover:bg-background/10 hover:text-background"
          >
            <Link href="/precios">Ver precios</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
