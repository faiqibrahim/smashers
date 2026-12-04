/**
 * Contact / business-info links derived from config (Settings tab): phone and
 * WhatsApp hrefs, social buttons (blank or "#" hidden), Google Maps links and
 * the keyless Maps embed, and the owner-entered Google rating line.
 */

import type { Config } from "@/types";

/** A usable external link (not blank / "#"). */
export function isLink(v: string | null | undefined): v is string {
  const s = (v ?? "").trim();
  return !!s && s !== "#";
}

/** "+92 370 7350426" / "0370 7350426" → "tel:+923707350426". */
export function telHref(phone: string): string {
  let d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  else if (d.startsWith("0")) d = "+92" + d.slice(1);
  else if (!d.startsWith("+") && d.startsWith("92")) d = "+" + d;
  return "tel:" + d;
}

export interface SocialLink {
  key: "ig" | "fb" | "yt" | "wa";
  /** Short text fallback (the footer draws the brand icon). */
  label: string;
  /** Accessible name. */
  name: string;
  href: string;
}

const SOCIAL: { key: SocialLink["key"]; label: string; name: string }[] = [
  { key: "ig", label: "IG", name: "Instagram" },
  { key: "fb", label: "FB", name: "Facebook" },
  { key: "yt", label: "YT", name: "YouTube" },
  { key: "wa", label: "WA", name: "WhatsApp" },
];

/** Social buttons in display order; blank / "#" settings are hidden. */
export function socialLinks(config: Config): SocialLink[] {
  return SOCIAL.filter((s) => isLink(config.social[s.key])).map((s) => ({
    ...s,
    href: config.social[s.key].trim(),
  }));
}

/** Where "Google reviews" points: `reviewsUrl`, else the Maps link. */
export function reviewsHref(config: Config): string {
  return isLink(config.reviewsUrl) ? config.reviewsUrl.trim() : config.mapsUrl;
}

/** Keyless Google Maps embed URL for a place query; `null` when blank. */
export function mapsEmbedSrc(query: string): string | null {
  const q = query.trim();
  return q ? `https://maps.google.com/maps?q=${encodeURIComponent(q)}&output=embed` : null;
}

/** "★ 4.8 · 57 Google reviews" parts, or `null` when no rating is set. */
export function ratingLine(config: Config): { rating: string; reviews: string } | null {
  const r = config.googleRating;
  if (r == null || !Number.isFinite(r) || r <= 0) return null;
  const n = config.googleReviews;
  return {
    rating: r.toFixed(1),
    reviews:
      n != null && n > 0
        ? `${n.toLocaleString("en-US")} Google review${n === 1 ? "" : "s"}`
        : "on Google",
  };
}
