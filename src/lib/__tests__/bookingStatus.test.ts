import { describe, it, expect } from "vitest";
import { blocksSlot, effectiveBooking, holdExpiry } from "@/lib/bookingStatus";
import type { Booking } from "@/types";

const T0 = new Date(Date.UTC(2026, 11, 2, 7, 0));
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const base: Booking = {
  id: "b1", phone: "0300", firstName: "A", lastName: "K", tables: [1], dateISO: "2026-12-03",
  startMin: 600, endMin: 660, durLabel: "1 hr", players: 2, total: 600, status: "held",
};

describe("booking lifecycle timers", () => {
  it("a hold lasts 10 minutes, then is expired and stops blocking", () => {
    const held = { ...base, holdExpiresAt: holdExpiry(T0) };
    expect(effectiveBooking(held, at(9.9)).status).toBe("held");
    expect(blocksSlot(held, at(9.9))).toBe(true);
    expect(effectiveBooking(held, at(10)).status).toBe("expired");
    expect(blocksSlot(held, at(10))).toBe(false);
  });

  it("awaiting auto-confirms 15 minutes after submission (decidedBy auto)", () => {
    const awaiting: Booking = { ...base, status: "awaiting", submittedAt: T0.toISOString() };
    expect(effectiveBooking(awaiting, at(14)).status).toBe("awaiting");
    expect(effectiveBooking(awaiting, at(15))).toMatchObject({ status: "confirmed", decidedBy: "auto" });
    expect(blocksSlot(awaiting, at(1))).toBe(true);
  });

  it("final statuses are untouched; denied/expired/cancelled never block", () => {
    for (const status of ["denied", "expired", "cancelled", "no-show"] as const) {
      expect(blocksSlot({ ...base, status }, T0)).toBe(false);
    }
    expect(blocksSlot({ ...base, status: "confirmed" }, at(9999))).toBe(true);
  });
});
