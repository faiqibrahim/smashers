/**
 * Config defaults and merge logic. Ported from `smashers-data.js`.
 *
 * The design's `loadConfig()` both *read* `localStorage` and *deep-merged* the
 * result over `DEFAULT_CONFIG`. Here we keep only the pure merge (`mergeConfig`);
 * the storage read moves into the data-access seam (`lib/data`, Phase 2) so this
 * module stays framework- and storage-agnostic.
 */

import type { Config } from "@/types";

export const DEFAULT_CONFIG: Config = {
  arena: "Smashers",
  heroEyebrow: "WAPDA TOWN · LAHORE · OPEN 9AM–11PM DAILY",
  heroSub:
    "Eight tournament-grade tables. Real-time booking. Leagues, coaching, and corporate nights — all under one roof in the heart of the city.",
  footerBlurb:
    "Lahore's home for serious table tennis. Eight pro tables, certified coaching, and a community that never stops rallying.",
  tables: 8,
  pricing: {
    defaultRate: 600,
    membership: 7500,
    coaching: 1800,
    rules: [
      {
        id: "pr1",
        label: "Peak evenings",
        from: 1020,
        to: 1500,
        price: 900,
        tables: [],
        days: [],
      },
    ],
  },
  hoursWeekday: "9AM – 11PM",
  hoursWeekend: "9AM – 12AM",
  openFrom: 9,
  openTo: 25,
  contactPhone: "+92 300 000 0000",
  contactEmail: "hello@smashers.pk",
  address: "Block J3, Wapda Town\nLahore, Pakistan",
  social: { ig: "#", fb: "#", wa: "#" },
  bankName: "",
  bankAccountTitle: "",
  bankAccountNumber: "",
  staffPass: "smash123",
  events: [
    {
      id: "e1",
      title: "Friday Night Smash",
      desc: "Weekly knockout. 32 players, single elimination, cash pot.",
      day: "03",
      month: "JUL",
      color: "#ff5e1a",
      time: "FRI · 7PM",
      price: "Rs 500 entry",
      public: true,
      capacity: 32,
      tables: [1, 2, 3, 4, 5, 6, 7, 8],
      startMin: 1140,
      endMin: 1320,
      days: [5],
      dateISO: null,
    },
    {
      id: "e2",
      title: "Corporate League",
      desc: "Six-week team league for offices across Lahore. Trophies await.",
      day: "12",
      month: "JUL",
      color: "#2f86d8",
      time: "SAT · 5PM",
      price: "Team entry",
      public: false,
      capacity: 0,
      tables: [1, 2, 3, 4],
      startMin: 1020,
      endMin: 1140,
      days: [6],
      dateISO: null,
    },
    {
      id: "e3",
      title: "Ladies' Night",
      desc: "Free coaching, music and round-robin play. All levels welcome.",
      day: "18",
      month: "JUL",
      color: "#7b2ff7",
      time: "THU · 6PM",
      price: "Free",
      public: true,
      capacity: 24,
      tables: [5, 6, 7, 8],
      startMin: 1080,
      endMin: 1260,
      days: [4],
      dateISO: null,
    },
    {
      id: "e4",
      title: "Junior Camp",
      desc: "Two-day intensive for ages 8–16 with our national coaches.",
      day: "26",
      month: "JUL",
      color: "#0f9d58",
      time: "SAT–SUN",
      price: "Rs 4,000",
      public: true,
      capacity: 16,
      tables: [1, 2, 3],
      startMin: 600,
      endMin: 780,
      days: [6, 0],
      dateISO: null,
    },
  ],
  maintenance: [],
};

/** Structured clone via JSON (matches the design's `clone`). */
export function clone<T>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}

/**
 * Deep-merge a raw (possibly partial / legacy) saved config over
 * `DEFAULT_CONFIG`, mirroring the design's `loadConfig` merge. Tolerates the
 * legacy `pricing.offPeak` field and missing arrays. Never mutates its input.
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
  merged.pricing = { ...DEFAULT_CONFIG.pricing, ...rawPricing } as Config["pricing"];
  if (merged.pricing.defaultRate == null) {
    merged.pricing.defaultRate =
      (rawPricing.offPeak as number | undefined) ?? 600;
  }
  if (!Array.isArray(merged.pricing.rules)) {
    merged.pricing.rules = clone(DEFAULT_CONFIG.pricing.rules);
  }

  merged.social = {
    ...DEFAULT_CONFIG.social,
    ...((c.social ?? {}) as Record<string, unknown>),
  } as Config["social"];

  if (!Array.isArray(merged.events)) merged.events = clone(DEFAULT_CONFIG.events);
  if (!Array.isArray(merged.maintenance)) merged.maintenance = [];

  return merged;
}
