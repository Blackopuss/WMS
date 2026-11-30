import { Archivo, IBM_Plex_Sans } from "next/font/google";

/**
 * Type of the public site (WMS-104): Archivo, a little wide, for titles and
 * the brand, and IBM Plex Sans for reading. The app keeps Inter (its design
 * system); these load only on the public pages.
 */
export const siteDisplay = Archivo({
  variable: "--font-site-display",
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
});

export const siteBody = IBM_Plex_Sans({
  variable: "--font-site-body",
  subsets: ["latin"],
  display: "swap",
});

/** Classes that give an element (and what it contains) the site's type. */
export const SITE_TYPE = `site ${siteDisplay.variable} ${siteBody.variable}`;
