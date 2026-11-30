import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

/** «Anterior · Página N de M · Siguiente» of a console list paged in the database. */
export function Pager({
  label,
  page,
  pages,
  href,
}: {
  label: string;
  page: number;
  pages: number;
  href: (page: number) => string;
}) {
  if (pages <= 1) return null;
  return (
    <nav
      aria-label={label}
      className="flex items-center justify-between gap-3 border-t p-4 sm:px-5"
    >
      {page > 1 ? (
        <Button asChild variant="outline">
          <Link href={href(page - 1)} rel="prev">
            <ChevronLeft aria-hidden="true" data-icon="inline-start" />
            Anterior
          </Link>
        </Button>
      ) : (
        <span aria-hidden="true" />
      )}
      <p className="text-sm text-muted-foreground tabular-nums">
        Página {page} de {pages}
      </p>
      {page < pages ? (
        <Button asChild variant="outline">
          <Link href={href(page + 1)} rel="next">
            Siguiente
            <ChevronRight aria-hidden="true" data-icon="inline-end" />
          </Link>
        </Button>
      ) : (
        <span aria-hidden="true" />
      )}
    </nav>
  );
}
