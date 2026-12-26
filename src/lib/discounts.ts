/**
 * Discounts: deals / promo codes (the sheet's Deals tab), a customer's personal
 * discount (Customers `discount`), and membership-plan discounts (Plans tab).
 * Pure and unit-tested; the server is the only place that applies them (deals
 * and personal discounts are never sent to the browser).
 *
 * Rule: discounts **don't stack** — the single biggest one that applies wins.
 */

import type { DateISO, Plan, Weekday } from "@/types";

export type DealScope = "bookings" | "events" | "all";

/** One row of the Deals tab. */
export interface Deal {
  id: string;
  /** Shown to the customer, e.g. "Weekday happy hour". */
  name: string;
  /** Promo code the customer types; blank = applies automatically. */
  code: string;
  /** % off (takes priority over `amount`). */
  percent: number;
  /** Rs off the booking / registration when `percent` is 0. */
  amount: number;
  appliesTo: DealScope;
  /** Session type ids (bookings); empty = any. */
  sessions: string[];
  /** Event ids (events); empty = any. */
  events: string[];
  /** Weekdays; empty = any day. */
  days: Weekday[];
  /** Booking start window (day-minutes), e.g. 3–6 PM happy hour; null = any time. */
  startMin: number | null;
  endMin: number | null;
  /** Valid from / to (inclusive); null = open-ended. */
  from: DateISO | null;
  to: DateISO | null;
  /** Only these customers (phones); empty = everyone. */
  phones: string[];
  /** Only members of these plan ids; empty = no plan needed. */
  plans: string[];
  active: boolean;
}

export interface DiscountContext {
  kind: "booking" | "event";
  /** Price before discount, Rs. */
  base: number;
  dateISO: DateISO;
  dow: Weekday;
  /** Booking start (day-minutes); events ignore the time window. */
  startMin?: number;
  session?: string;
  eventId?: string;
  phone: string;
  /** Promo code typed by the customer ("" = none). */
  code: string;
  /** The customer's personal discount, % (Customers tab; 0 = none). */
  personalPercent: number;
  /** The customer's current membership plan, if any. */
  plan: Plan | null;
}

/**
 * What happened to a typed promo code: none typed, applied, a bigger discount
 * won, or rejected — unknown code (`invalid`), switched off in the sheet
 * (`inactive`), past its `to` date (`expired`), or its conditions (day, time,
 * session, event, customer, start date) don't fit this purchase (`not-eligible`).
 */
export type CodeStatus = "none" | "applied" | "not-better" | "invalid" | "inactive" | "expired" | "not-eligible";

/** Rejected codes refuse the booking / registration. */
export const codeRejected = (s: CodeStatus | undefined) =>
  s === "invalid" || s === "inactive" || s === "expired" || s === "not-eligible";

/** Customer-facing message for a rejected code. */
export function codeMessage(s: CodeStatus, code: string, what = "booking"): string {
  switch (s) {
    case "inactive":
      return `Code ${code} is no longer active.`;
    case "expired":
      return `Code ${code} has expired.`;
    case "not-eligible":
      return `Code ${code} isn't valid for this ${what} (check its day, time or dates).`;
    default:
      return `Code ${code} isn't a valid promo code.`;
  }
}

/** Why a code that exists in the Deals tab didn't apply. */
function codeRejection(deals: Deal[], code: string, ctx: DiscountContext): CodeStatus {
  const same = deals.filter((d) => d.code && sameCode(d.code, code));
  if (!same.length) return "invalid";
  if (same.every((d) => !d.active)) return "inactive";
  if (same.filter((d) => d.active).every((d) => d.to && ctx.dateISO > d.to)) return "expired";
  return "not-eligible";
}

export interface Discount {
  /** Rs off (0 = no discount). */
  amount: number;
  /** e.g. "WELCOME10 · 10% off"; "" when no discount. */
  label: string;
  /** What happened to the typed promo code. */
  codeStatus: CodeStatus;
}

const pct = (base: number, percent: number) => Math.round((base * percent) / 100);

/** "10% off" / "Rs 200 off". */
function offLabel(percent: number, amount: number): string {
  return percent > 0 ? `${percent}% off` : `Rs ${amount.toLocaleString("en-US")} off`;
}

/** Whether a deal's conditions (everything except the code) fit this purchase. */
export function dealApplies(d: Deal, ctx: DiscountContext): boolean {
  if (!d.active || (d.percent <= 0 && d.amount <= 0)) return false;
  if (d.appliesTo !== "all" && d.appliesTo !== (ctx.kind === "booking" ? "bookings" : "events")) return false;
  if (d.from && ctx.dateISO < d.from) return false;
  if (d.to && ctx.dateISO > d.to) return false;
  if (d.days.length && !d.days.includes(ctx.dow)) return false;
  if (ctx.kind === "booking") {
    if (d.sessions.length && !d.sessions.includes(ctx.session ?? "")) return false;
    if (d.startMin != null && d.endMin != null && ctx.startMin != null) {
      if (ctx.startMin < d.startMin || ctx.startMin >= d.endMin) return false;
    }
  } else if (d.events.length && !d.events.includes(ctx.eventId ?? "")) {
    return false;
  }
  if (d.phones.length && !d.phones.includes(ctx.phone)) return false;
  if (d.plans.length && !(ctx.plan && d.plans.includes(ctx.plan.id))) return false;
  return true;
}

const sameCode = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

/** The best single discount for this purchase (never more than the price). */
export function bestDiscount(deals: Deal[], ctx: DiscountContext): Discount {
  const code = ctx.code.trim();
  type Candidate = { amount: number; label: string; fromCode: boolean };
  const candidates: Candidate[] = [];

  let codeMatched = false;
  for (const d of deals) {
    if (d.code && (!code || !sameCode(d.code, code))) continue;
    if (!dealApplies(d, ctx)) continue;
    if (d.code) codeMatched = true;
    const amount = d.percent > 0 ? pct(ctx.base, d.percent) : d.amount;
    const head = d.code ? d.code.toUpperCase() : d.name || "Deal";
    candidates.push({ amount, label: `${head} · ${offLabel(d.percent, d.amount)}`, fromCode: !!d.code });
  }
  if (ctx.personalPercent > 0) {
    candidates.push({
      amount: pct(ctx.base, ctx.personalPercent),
      label: `Personal discount · ${ctx.personalPercent}% off`,
      fromCode: false,
    });
  }
  const planPercent = ctx.plan ? (ctx.kind === "booking" ? ctx.plan.discount : ctx.plan.eventDiscount) : 0;
  if (ctx.plan && planPercent > 0) {
    candidates.push({
      amount: pct(ctx.base, planPercent),
      label: `${ctx.plan.name} member · ${planPercent}% off`,
      fromCode: false,
    });
  }

  const best = candidates
    .map((c) => ({ ...c, amount: Math.max(0, Math.min(ctx.base, c.amount)) }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount || Number(b.fromCode) - Number(a.fromCode))[0];

  const codeStatus: CodeStatus = !code
    ? "none"
    : !codeMatched
      ? codeRejection(deals, code, ctx)
      : best?.fromCode
        ? "applied"
        : "not-better";
  return best ? { amount: best.amount, label: best.label, codeStatus } : { amount: 0, label: "", codeStatus };
}

/** A customer's plan if it's active and not expired on `dateISO` (planUntil blank = open-ended). */
export function activePlan(plans: Plan[], planId: string, planUntil: string, dateISO: DateISO): Plan | null {
  if (!planId) return null;
  if (planUntil && planUntil < dateISO) return null;
  return plans.find((p) => p.id === planId && p.active) ?? null;
}
