import type { Config } from "@/types";
import { isLink } from "./contact";

/**
 * The club's details for Google search (client, 2026-12-28): schema.org JSON-LD
 * — name, address, phone, map, weekly opening hours, prices and social pages —
 * so a search can show Smashers with its hours and a map pin. Pure; built from
 * the sheet's Settings / Hours (or the defaults). No ratings: Google ignores a
 * business's own review stars.
 */
export function clubJsonLd(cfg: Config, site: string): Record<string, unknown> {
  const url = site.replace(/\/$/, "");
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const hhmm = (m: number) => {
    const d = ((m % 1440) + 1440) % 1440;
    return `${String(Math.floor(d / 60)).padStart(2, "0")}:${String(d % 60).padStart(2, "0")}`;
  };
  // Weekly rows only (a dated row is a one-off change); days with the same hours share one entry.
  const groups = new Map<string, string[]>();
  for (const h of cfg.hours) {
    if (h.dateISO || h.closed || h.day == null) continue;
    const key = `${hhmm(h.openMin)}|${hhmm(h.closeMin)}`;
    groups.set(key, [...(groups.get(key) ?? []), DAYS[h.day]]);
  }
  const prices = cfg.pricing.sessions.map((s) => s.price).filter((p) => p > 0);
  const sameAs = Object.values(cfg.social).filter((v) => isLink(v));
  const out: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "SportsActivityLocation",
    "@id": `${url}/#club`,
    name: "Smashers Table Tennis Club",
    alternateName: "Smashers",
    description: "Table tennis club in Wapda Town, Lahore: pro tables, live online booking, a weekend ranking league and coached group training.",
    url: `${url}/`,
    logo: `${url}/icons/icon-512.png`,
    image: `${url}/opengraph-image.jpg`,
    sport: "Table tennis",
    address: {
      "@type": "PostalAddress",
      streetAddress: cfg.address.replace(/\.\s*$/, ""),
      addressLocality: "Lahore",
      addressRegion: "Punjab",
      addressCountry: "PK",
    },
    openingHoursSpecification: [...groups].map(([key, days]) => {
      const [opens, closes] = key.split("|");
      return { "@type": "OpeningHoursSpecification", dayOfWeek: days, opens, closes };
    }),
  };
  if (cfg.contactPhone.trim()) out.telephone = cfg.contactPhone.trim();
  if (cfg.contactEmail.trim()) out.email = cfg.contactEmail.trim();
  if (isLink(cfg.mapsUrl)) out.hasMap = cfg.mapsUrl.trim();
  if (prices.length) {
    out.priceRange = `Rs ${Math.min(...prices).toLocaleString("en-US")}–${Math.max(...prices).toLocaleString("en-US")} per hour`;
    out.currenciesAccepted = "PKR";
  }
  if (sameAs.length) out.sameAs = sameAs.map((s) => s.trim());
  return out;
}

/** JSON for a `<script type="application/ld+json">` — `<` escaped so it can't end the script. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
