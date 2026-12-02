/**
 * Pricing engine. A booking's price depends only on its **session type**
 * (Singles / Doubles / Mix — `config.pricing.sessions`): Rs per table per hour,
 * charged in 30-minute steps (a half-hour costs half the hourly rate).
 */

import type { Config, SessionType } from "@/types";
import { SLOT_MINUTES } from "@/lib/time";

/** The session type with `id`, else the first configured one (the default pick). */
export function sessionFor(cfg: Config, id: string | null | undefined): SessionType | null {
  const list = cfg.pricing?.sessions ?? [];
  return list.find((s) => s.id === id) ?? list[0] ?? null;
}

/** Price (PKR) of one table for `durSlots` 30-minute slots at an hourly `rate`. */
export function slotPrice(rate: number, durSlots: number): number {
  return Math.round((rate * durSlots * SLOT_MINUTES) / 60);
}

/** Total (PKR): session rate × duration × number of tables. */
export function computeTotal(
  cfg: Config,
  sessionId: string | null | undefined,
  tables: number[],
  durSlots: number,
): number {
  const s = sessionFor(cfg, sessionId);
  if (!s) return 0;
  return slotPrice(s.price, durSlots) * tables.length;
}
