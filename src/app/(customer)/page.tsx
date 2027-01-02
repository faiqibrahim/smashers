import { CustomerSurface } from "@/components/customer";
import { DEFAULT_CONFIG } from "@/lib/config";
import { clubJsonLd, jsonLdScript } from "@/lib/structuredData";
import { siteConfig } from "@/server/siteConfig";

// The page carries the sheet's texts + the Google search details: rebuilt at most every 5 minutes.
export const revalidate = 300;
// Built ahead and served from the CDN (the sheet client asks with no-store, which would
// otherwise make every visit re-render the page and wait on the sheet).
export const dynamic = "force-static";

/**
 * Customer site (dark theme). The single scrolling page — nav, hero, marquee,
 * rates, booking, events, CTA, footer, and modals — is composed by
 * `CustomerSurface` (docs/04-customer-app.md). Plus the club's details for
 * Google (schema.org JSON-LD, `lib/structuredData.ts`).
 */
export default async function CustomerHome() {
  const sheet = await siteConfig();
  const cfg = sheet ?? DEFAULT_CONFIG;
  const site = process.env.URL ?? "https://smashers-arena.netlify.app";
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(clubJsonLd(cfg, site)) }} />
      <CustomerSurface initialConfig={sheet} />
    </>
  );
}
