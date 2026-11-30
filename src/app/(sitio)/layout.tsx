import { getSessionCookie } from "better-auth/cookies";
import { headers } from "next/headers";

import { SITE_TYPE } from "./fonts";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/**
 * Public site (landing, prices, about, legal). Nothing here reads business
 * data; the session cookie only changes the header's buttons.
 */
export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const signedIn = Boolean(getSessionCookie(await headers()));
  return (
    <div className={`${SITE_TYPE} flex min-h-dvh flex-col`}>
      <SiteHeader signedIn={signedIn} />
      <main id="contenido" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
