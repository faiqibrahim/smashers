import { CustomerSurface } from "@/components/customer";
import { DEFAULT_CONFIG } from "@/lib/config";
import { clubJsonLd, jsonLdScript } from "@/lib/structuredData";
import { getService } from "@/server/http";
import type { Config } from "@/types";

// The Google search details follow the sheet: rebuilt at most once an hour.
export const revalidate = 3600;
// Built ahead and served from the CDN (the sheet client asks with no-store, which would
// otherwise make every visit re-render the page and wait on the sheet).
export const dynamic = "force-static";

/** The sheet's config for the search details; the defaults if the sheet is slow or not set up (demo / previews). */
async function searchConfig(): Promise<Config> {
  try {
    return await Promise.race([
      getService().getConfig(),
      new Promise<Config>((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
    ]);
  } catch {
    return DEFAULT_CONFIG;
  }
}

/**
 * Customer site (dark theme). The single scrolling page — nav, hero, marquee,
 * rates, booking, events, CTA, footer, and modals — is composed by
 * `CustomerSurface` (docs/04-customer-app.md). Plus the club's details for
 * Google (schema.org JSON-LD, `lib/structuredData.ts`).
 */
export default async function CustomerHome() {
  const cfg = await searchConfig();
  const site = process.env.URL ?? "https://smashers-arena.netlify.app";
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(clubJsonLd(cfg, site)) }} />
      <CustomerSurface />
    </>
  );
}
