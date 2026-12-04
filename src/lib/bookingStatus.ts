/**
 * Booking lifecycle rules for the WhatsApp payment flow
 * (docs/14-whatsapp-booking.md). Pure functions so the browser, the server and
 * the sweep job all agree on what a booking's status *is* at a given moment.
 */

import type { Booking, BookingStatus } from "@/types";

/** Customer has this long to upload the payment screenshot. */
export const HOLD_MINUTES = 10;
/** Staff have this long to tap Confirm/Deny before the booking auto-confirms. */
export const APPROVAL_MINUTES = 15;

/** Statuses that occupy the slot on the grid. */
export const BLOCKING: ReadonlySet<BookingStatus> = new Set(["held", "awaiting", "confirmed"]);

export function holdExpiry(now: Date): string {
  return new Date(now.getTime() + HOLD_MINUTES * 60_000).toISOString();
}

export function approvalDeadline(b: Pick<Booking, "submittedAt">): number | null {
  return b.submittedAt ? Date.parse(b.submittedAt) + APPROVAL_MINUTES * 60_000 : null;
}

/**
 * The status a booking has *now*, applying the two timers lazily:
 * an unpaid `held` past `holdExpiresAt` → `expired`; an `awaiting` past its
 * approval window → `confirmed` (auto). Everything else is returned as stored.
 */
export function effectiveBooking(b: Booking, now: Date): Booking {
  const t = now.getTime();
  if (b.status === "held" && b.holdExpiresAt && Date.parse(b.holdExpiresAt) <= t) {
    return { ...b, status: "expired" };
  }
  const deadline = b.status === "awaiting" ? approvalDeadline(b) : null;
  if (deadline !== null && deadline <= t) {
    return { ...b, status: "confirmed", decidedBy: "auto", decidedAt: new Date(deadline).toISOString() };
  }
  return b;
}

/** Whether this booking occupies its tables right now. */
export function blocksSlot(b: Booking, now: Date = new Date()): boolean {
  return BLOCKING.has(effectiveBooking(b, now).status);
}
