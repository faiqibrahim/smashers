/**
 * Pricing engine. Ported verbatim from `smashers-data.js` (`rateAt`,
 * `computeTotal`). The first matching rule wins; otherwise `defaultRate` applies.
 */

import type { Config, Weekday } from "@/types";
import { SLOT_MINUTES } from "@/lib/time";

/**
 * Hourly rate (PKR) for a `table` at day-minute `min` on weekday `dow`.
 * Returns the first matching rule's price, else `pricing.defaultRate` (600).
 */
export function rateAt(
  cfg: Config,
  table: number,
  min: number,
  dow: Weekday,
): number {
  const p = cfg.pricing ?? ({} as Config["pricing"]);
  const rules = p.rules ?? [];
  for (const r of rules) {
    const inT = min >= r.from && min < r.to;
    const inTab = !r.tables || r.tables.length === 0 || r.tables.includes(table);
    const inDay = !r.days || r.days.length === 0 || r.days.includes(dow);
    if (inT && inTab && inDay) return r.price;
  }
  return p.defaultRate != null ? p.defaultRate : 600;
}

/**
 * Total (PKR) for a booking: sum, over each 30-minute slot and each table, of
 * `rateAt / 2`, rounded. Handles per-table and per-window pricing automatically.
 */
export function computeTotal(
  cfg: Config,
  tables: number[],
  startMin: number,
  durSlots: number,
  dow: Weekday,
): number {
  let total = 0;
  for (let k = 0; k < durSlots; k++) {
    const min = startMin + k * SLOT_MINUTES;
    for (const table of tables) {
      total += rateAt(cfg, table, min, dow) / 2;
    }
  }
  return Math.round(total);
}
