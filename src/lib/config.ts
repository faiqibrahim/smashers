/**
 * Config defaults and merge logic. Ported from `smashers-data.js`.
 *
 * The design's `loadConfig()` both *read* `localStorage` and *deep-merged* the
 * result over `DEFAULT_CONFIG`. Here we keep only the pure merge (`mergeConfig`);
 * the storage read moves into the data-access seam (`lib/data`, Phase 2) so this
 * module stays framework- and storage-agnostic.
 */

import type { Config } from "@/types";

const WEEKDAY_HOURS = { openMin: 15 * 60, closeMin: 25 * 60 }; // 3 PM – 1 AM
const WEEKEND_HOURS = { openMin: 15 * 60, closeMin: 28 * 60 }; // 3 PM – 4 AM

export const DEFAULT_CONFIG: Config = {
  arena: "Smashers Table Tennis Club",
  heroEyebrow: "WAPDA TOWN · LAHORE · OPEN FROM 3PM DAILY",
  heroTagline: "Where Lahore comes to smash.",
  heroButton: "Book a table →",
  heroButton2: "View rates",
  heroStatTables: "Pro tables",
  heroStatHours: "Latest close",
  heroSub:
    "Tournament-grade tables. Real-time booking. A weekend ranking league and coached group training — all under one roof in Wapda Town.",
  footerBlurb:
    "Lahore's home for serious table tennis. Pro tables, a weekend ranking league, and coached group training.",
  tables: 2,
  tableList: [
    { number: 1, name: "DC203", size: "15 ft × 28 ft", account: "Table 1" },
    { number: 2, name: "Apollo Onyx 2", size: "11 ft × 21 ft", account: "Table 2" },
  ],
  pricing: {
    sessions: [
      { id: "singles", label: "Singles", price: 1000 },
      { id: "doubles", label: "Doubles", price: 1400 },
      { id: "mix", label: "Singles & Doubles Mix", price: 1200 },
    ],
  },
  // Mon–Thu 3 PM – 1 AM; Fri–Sun 3 PM – 4 AM. The last booking may end at closing time.
  hours: ([1, 2, 3, 4, 5, 6, 0] as const).map((day) => ({
    day,
    dateISO: null,
    ...(day >= 1 && day <= 4 ? WEEKDAY_HOURS : WEEKEND_HOURS),
    closed: false,
    note: "",
  })),
  closingBuffer: 0,
  cancelCutoff: 90, // 1 h 30 min (client, 2026-12-06)
  slideshowSeconds: 5,
  dailyCodeLimit: 200, // club-wide WhatsApp codes per day (client, 2026-12-25)
  dailyMessageLimit: 1000, // all WhatsApp messages per day
  dailyPaymentsPerCustomer: 3, // payment screenshots per customer per day
  contactPhone: "+92 370 7350426",
  contactEmail: "",
  address: "2nd Floor, 336-K2, Chashma Road, Wapda Town, Lahore.",
  mapsUrl: "https://maps.app.goo.gl/EuGtQ4aExVjQK5bd7?g_st=ac",
  mapsEmbedQuery: "Smashers Table Tennis Club, 336-K2 Chashma Road, Wapda Town, Lahore",
  // Owner-managed (Settings tab): unknown until the owner enters the real numbers.
  googleRating: null,
  googleReviews: null,
  reviewsUrl: "",
  // Bank-transfer details for paying a held booking (owner fills these in the Settings tab).
  bankName: "",
  bankAccountTitle: "",
  bankAccountNumber: "",
  bankIban: "",
  bankQr: "",
  social: {
    ig: "https://www.instagram.com/smashers_tt",
    fb: "https://www.facebook.com/share/1KAQNugALJ/",
    yt: "https://youtube.com/@smashers_tt",
    wa: "https://wa.me/923707350426",
  },
  // Never ship a passcode in the client bundle; the staff gate is server-side only.
  staffPass: "",
  events: [
    {
      id: "ranking-league",
      title: "Smashers Table Tennis Ranking League",
      desc: "Play rated matches every weekend and climb the Smashers ladder.",
      day: "",
      month: "",
      color: "#ff5e1a",
      time: "SAT & SUN · FROM 3PM",
      price: "",
      fee: 800,
      account: "Leagues",
      public: true,
      capacity: 0,
      // No tables held until the league's end time is set (add tables + end in the sheet).
      tables: [],
      startMin: 15 * 60,
      endMin: 17 * 60,
      days: [6, 0],
      dateISO: null,
    },
    {
      id: "group-training",
      title: "Group Training",
      desc: "Coached group sessions: drills, footwork and match play for all levels.",
      day: "",
      month: "",
      color: "#2f86d8",
      time: "SAT & SUN · 5–7PM",
      price: "",
      fee: 2500,
      account: "Training Session",
      public: true,
      capacity: 0,
      tables: [1, 2],
      startMin: 17 * 60,
      endMin: 19 * 60,
      days: [6, 0],
      dateISO: null,
    },
  ],
  maintenance: [],
  // No membership yet (client spec 2026-12-03); add rows to the Plans tab to offer one.
  plans: [],
  images: [],
  texts: {},
};

/** Structured clone via JSON (matches the design's `clone`). */
export function clone<T>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}

/**
 * Deep-merge a raw (possibly partial / legacy) saved config over
 * `DEFAULT_CONFIG`, mirroring the design's `loadConfig` merge. Missing or empty
 * lists (sessions, tables, hours) fall back to the defaults; legacy fields
 * (peak-rate rules, membership, fixed open hours) are dropped. Never mutates its
 * input.
 */
export function mergeConfig(raw: unknown): Config {
  if (!raw || typeof raw !== "object") return clone(DEFAULT_CONFIG);

  const c = raw as Record<string, unknown>;
  const merged = clone(DEFAULT_CONFIG) as Config & Record<string, unknown>;

  // Shallow-copy every saved top-level key over the defaults.
  for (const k of Object.keys(c)) {
    merged[k] = c[k] as unknown;
  }

  const rawPricing = (c.pricing ?? {}) as Record<string, unknown>;
  merged.pricing = {
    sessions:
      Array.isArray(rawPricing.sessions) && rawPricing.sessions.length
        ? (rawPricing.sessions as Config["pricing"]["sessions"])
        : clone(DEFAULT_CONFIG.pricing.sessions),
  };

  if (!Array.isArray(merged.tableList) || !merged.tableList.length) {
    merged.tableList = clone(DEFAULT_CONFIG.tableList);
  }
  merged.tables = merged.tableList.length;
  if (!Array.isArray(merged.hours) || !merged.hours.length) merged.hours = clone(DEFAULT_CONFIG.hours);
  if (typeof merged.cancelCutoff !== "number" || !Number.isFinite(merged.cancelCutoff) || merged.cancelCutoff < 0) {
    merged.cancelCutoff = DEFAULT_CONFIG.cancelCutoff;
  }
  for (const k of ["dailyCodeLimit", "dailyMessageLimit", "dailyPaymentsPerCustomer"] as const) {
    if (typeof merged[k] !== "number" || !Number.isFinite(merged[k]) || merged[k] < 0) merged[k] = DEFAULT_CONFIG[k];
  }
  if (
    typeof merged.slideshowSeconds !== "number" ||
    !Number.isFinite(merged.slideshowSeconds) ||
    merged.slideshowSeconds < 2 ||
    merged.slideshowSeconds > 60
  ) {
    merged.slideshowSeconds = DEFAULT_CONFIG.slideshowSeconds;
  }
  if (typeof merged.closingBuffer !== "number" || !Number.isFinite(merged.closingBuffer)) {
    merged.closingBuffer = DEFAULT_CONFIG.closingBuffer;
  }

  merged.social = {
    ...DEFAULT_CONFIG.social,
    ...((c.social ?? {}) as Record<string, unknown>),
  } as Config["social"];

  if (!Array.isArray(merged.events)) merged.events = clone(DEFAULT_CONFIG.events);
  merged.events = merged.events.map((e) => ({ ...e, fee: typeof e.fee === "number" ? e.fee : 0 }));
  if (!Array.isArray(merged.maintenance)) merged.maintenance = [];
  // Older saved closures had a single `table` and no time range.
  merged.maintenance = merged.maintenance.map((m) => {
    const legacy = m as typeof m & { table?: number };
    return {
      id: m.id,
      tables: Array.isArray(m.tables) ? m.tables : legacy.table ? [legacy.table] : [],
      dateISO: m.dateISO ?? null,
      startMin: m.startMin ?? null,
      endMin: m.endMin ?? null,
      note: m.note ?? "",
    };
  });
  if (!Array.isArray(merged.plans)) merged.plans = [];
  if (!Array.isArray(merged.images)) merged.images = [];
  if (!merged.texts || typeof merged.texts !== "object" || Array.isArray(merged.texts)) merged.texts = {};
  for (const k of ["googleRating", "googleReviews"] as const) {
    const v = merged[k];
    if (typeof v !== "number" || !Number.isFinite(v)) merged[k] = null;
  }

  // Drop fields from older saved configs (peak rules, membership, fixed hours).
  for (const k of ["openFrom", "openTo", "hoursWeekday", "hoursWeekend"]) delete merged[k];

  return merged;
}
