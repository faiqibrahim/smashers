/**
 * Site texts the owner edits in the sheet's **Texts** tab (client, 2027-01-02:
 * "all text should be handled from Google Sheets"). One row per text:
 * key · text · where. The code only keeps the defaults below:
 *  - a missing row (or key) → the default;
 *  - a blank `text` → the line is hidden where it can be (`hide: true`),
 *    otherwise the default (a heading or button can't be empty);
 *  - `*word*` in a title → that word is orange.
 * All wording lives here (2027-01-02: "half on Settings, half on Texts is
 * confusing"); Settings keeps the club's details and numbers (name, address,
 * phone, rating, bank, links, limits).
 */

import { DEFAULT_CONFIG as C } from "./config.ts";

export interface TextDef {
  text: string;
  /** Shown in the sheet's `where` column so the owner knows what it changes. */
  where: string;
  /** A blank value hides it (else blank = default). */
  hide?: boolean;
}

const section = <N extends string>(name: N, label: string, title: string, sub: string) =>
  ({
    [`${name}.label`]: { text: label, where: `${name} section — small grey line above the title`, hide: true },
    [`${name}.title`]: { text: title, where: `${name} section — big title (*word* = orange)` },
    [`${name}.sub`]: { text: sub, where: `${name} section — line under the title`, hide: true },
  }) as Record<`${N}.${"label" | "title" | "sub"}`, TextDef>;

export const TEXT_DEFAULTS = {
  // ── Top of the home page (hero) ──
  "hero.eyebrow": { text: C.heroEyebrow, where: "Top of the page — small line above the club's name (computers)", hide: true },
  "hero.tagline": { text: C.heroTagline, where: "Top of the page — line under the club's name (*word* = orange; else the last word)", hide: true },
  "hero.sub": { text: C.heroSub, where: "Top of the page — paragraph (computers)", hide: true },
  "hero.button": { text: C.heroButton, where: "Top of the page — orange button" },
  "hero.button2": { text: C.heroButton2, where: "Top of the page — second button (rates)", hide: true },
  "hero.statTables": { text: C.heroStatTables, where: "Top of the page — label under the number of tables", hide: true },
  "hero.statHours": { text: C.heroStatHours, where: "Top of the page — label under the opening hours", hide: true },

  // ── Orange band under the hero (one row per word group; blank = left out) ──
  "band.1": { text: "Live Booking", where: "Orange scrolling band under the top", hide: true },
  "band.2": { text: "Ranking League", where: "Orange scrolling band under the top", hide: true },
  "band.3": { text: "Group Training", where: "Orange scrolling band under the top", hide: true },
  "band.4": { text: "Singles · Doubles · Mix", where: "Orange scrolling band under the top", hide: true },
  "band.5": { text: "", where: "Orange scrolling band under the top (extra)", hide: true },
  "band.6": { text: "", where: "Orange scrolling band under the top (extra)", hide: true },

  // ── Sections (home page, top to bottom) ──
  ...section("offers", "What's new", "Offers & *updates*", "Deals, leagues and news from the club."),
  ...section("rates", "Rates", "Pick your *session*", "Prices per table. Book in half hours — half an hour is half the price."),
  "rates.note": { text: "Prices are per table.", where: "rates section — small note under the price list (phones)", hide: true },
  ...section("live", "Live schedule", "On the tables *now*", "Which tables are free right now, and what's on next."),
  ...section("booking", "Book a table", "Grab your *table*", "Pick a day, a start time and a table — you see the price before you book."),
  ...section("events", "What's on", "Leagues & *training*", "Weekend Ranking League and Group Training — register by the day."),
  ...section("gallery", "Gallery", "Smash *moments*", "Life at Smashers Table Tennis Club."),
  ...section("visit", "Visit us", "Find us in *Wapda Town*", "Directions, contact and reviews."),
  "visit.directions": { text: "Get directions →", where: "visit section — directions button" },
  "visit.reviews": { text: "Read our reviews on Google", where: "visit section — reviews button" },

  // ── Closing band above the footer ──
  "cta.label": { text: "Ready when you are", where: "Orange box above the footer — small line", hide: true },
  "cta.title": { text: "Your table is one tap away.", where: "Orange box above the footer — big title" },
  "cta.button": { text: "Book a table now →", where: "Orange box above the footer — button" },

  // ── Rankings page ──
  ...section("rankings", "Ranking League", "*Rankings*", "Every league's ranking points, added up. Play more leagues, finish higher, climb the table."),

  // ── Top links on computers ──
  "nav.rates": { text: "Rates", where: "Top menu link (computers)" },
  "nav.booking": { text: "Booking", where: "Top menu link (computers)" },
  "nav.events": { text: "Events", where: "Top menu link (computers)" },
  "nav.rankings": { text: "Rankings", where: "Top menu link (computers)" },
  "nav.visit": { text: "Visit", where: "Top menu link (computers)" },

  // ── Phone menu (☰) and the footer's Explore list ──
  "menu.home": { text: "Home", where: "Phone menu + footer link" },
  "menu.home.hint": { text: "Back to the top", where: "Phone menu — small line under Home", hide: true },
  "menu.offers": { text: "Offers & updates", where: "Phone menu + footer link" },
  "menu.offers.hint": { text: "What's new at the club", where: "Phone menu — small line under Offers & updates", hide: true },
  "menu.rates": { text: "Rates & tables", where: "Phone menu + footer link" },
  "menu.rates.hint": { text: "Prices per hour", where: "Phone menu — small line under Rates & tables", hide: true },
  "menu.live": { text: "Live schedule", where: "Phone menu + footer link" },
  "menu.live.hint": { text: "What's on now", where: "Phone menu — small line under Live schedule", hide: true },
  "menu.booking": { text: "Book a table", where: "Phone menu + footer link" },
  "menu.booking.hint": { text: "Pick a day and time", where: "Phone menu — small line under Book a table", hide: true },
  "menu.events": { text: "Leagues & training", where: "Phone menu + footer link" },
  "menu.events.hint": { text: "Register for an event", where: "Phone menu — small line under Leagues & training", hide: true },
  "menu.rankings": { text: "Rankings & results", where: "Phone menu + footer link" },
  "menu.rankings.hint": { text: "Top 5 and league standings", where: "Phone menu — small line under Rankings & results", hide: true },
  "menu.gallery": { text: "Gallery", where: "Phone menu + footer link" },
  "menu.gallery.hint": { text: "Smash moments", where: "Phone menu — small line under Gallery", hide: true },
  "menu.visit": { text: "Visit us", where: "Phone menu + footer link" },
  "menu.visit.hint": { text: "Address, map, directions", where: "Phone menu — small line under Visit us", hide: true },

  // ── Top bar, phone menu buttons, open / closed ──
  "nav.book": { text: "Book a table", where: "Top bar — orange button (small phones show the first word)" },
  "nav.login": { text: "Log in", where: "Top bar — log in button" },
  "nav.account": { text: "My bookings", where: "Top bar — button when logged in" },
  "menu.login": { text: "Log in / Sign up", where: "Phone menu — button at the bottom (logged out)" },
  "menu.account": { text: "My bookings", where: "Phone menu — button at the bottom (logged in; the first name is added)" },
  "install.button": { text: "Install the Smashers app", where: "Phone menu + footer — install button" },
  "status.open": { text: "Open now", where: "Top bar, phone menu, footer — when open (small phones: first word)" },
  "status.closed": { text: "Closed", where: "Top bar, phone menu, footer — when closed" },

  // ── Phone tab bar (bottom) ──
  "tabs.home": { text: "Home", where: "Phone tab bar" },
  "tabs.book": { text: "Book", where: "Phone tab bar" },
  "tabs.rankings": { text: "Rankings", where: "Phone tab bar" },
  "tabs.me": { text: "Me", where: "Phone tab bar (logged in)" },
  "tabs.login": { text: "Log in", where: "Phone tab bar (logged out)" },

  // ── Footer ──
  "footer.blurb": { text: C.footerBlurb, where: "Footer — text under the logo", hide: true },
  "footer.bottom": { text: "LAHORE · PAKISTAN", where: "Footer — bottom line, right", hide: true },
} satisfies Record<string, TextDef>;

export type TextKey = keyof typeof TEXT_DEFAULTS;

/** Config fields that used to be Settings rows → their Texts key (the Texts row wins). */
export const TEXTS_FOR_CONFIG = {
  heroEyebrow: "hero.eyebrow",
  heroTagline: "hero.tagline",
  heroSub: "hero.sub",
  heroButton: "hero.button",
  heroButton2: "hero.button2",
  heroStatTables: "hero.statTables",
  heroStatHours: "hero.statHours",
  footerBlurb: "footer.blurb",
} as const satisfies Record<string, TextKey>;
/** What the sheet said: key → text ("" = blank). Only keys that have a row. */
export type SheetTexts = Partial<Record<string, string>>;

/** The text for `key`: the sheet's, the default, or "" (hidden). */
export function textFor(sheet: SheetTexts | undefined, key: TextKey): string {
  const def: TextDef = TEXT_DEFAULTS[key];
  const v = sheet?.[key];
  if (v == null) return def.text;
  const t = v.trim();
  if (!t) return def.hide ? "" : def.text;
  return t;
}

/** Texts tab rows → key → text (unknown keys are kept; harmless). */
export function textsFromRows(rows: { key?: string; text?: string }[]): SheetTexts {
  const out: SheetTexts = {};
  for (const r of rows) {
    const key = (r.key ?? "").trim();
    if (key) out[key] = r.text ?? "";
  }
  return out;
}

/** "Grab your *table*" → parts; `em` parts are drawn orange. */
export function emParts(text: string): { text: string; em: boolean }[] {
  return text
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .map((p) => (/^\*[^*]+\*$/.test(p) ? { text: p.slice(1, -1), em: true } : { text: p, em: false }));
}
