import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG } from "@/lib/config";
import { changeDays, changeStarts } from "@/lib/changeBooking";
import type { Booking } from "@/types";

const mine: Booking = {
  id: "b1", phone: "03001234567", firstName: "Sara", lastName: "A", tables: [1], dateISO: "2026-12-03",
  startMin: 1080, endMin: 1140, durLabel: "1 hr", total: 1000, status: "confirmed",
};
const other: Booking = { ...mine, id: "b2", phone: "", tables: [1, 2], startMin: 1200, endMin: 1260 };
const noon = { dateISO: "2026-12-03", minutes: 720 };

describe("change a booking: choices", () => {
  it("offers half-hour starts with enough free tables; our own slot counts as free", () => {
    const starts = changeStarts({ config: DEFAULT_CONFIG, bookings: [mine, other], booking: mine, dateISO: "2026-12-03", clock: noon, now: new Date("2026-12-03T07:00:00Z") });
    const at = (m: number) => starts.find((s) => s.startMin === m);
    expect(at(1080)?.freeTables).toEqual([1, 2]); // our own 6 PM slot
    expect(at(1200)).toBeUndefined(); // both tables taken 8–9 PM
    expect(at(1170)).toBeUndefined(); // 7:30 – 8:30 runs into it
    expect(at(1260)?.freeTables).toEqual([1, 2]);
    expect(starts.at(-1)?.startMin).toBe(1440); // 12 – 1 AM is the last 1-hour start (Thu closes 1 AM)
  });

  it("skips past starts and closed days", () => {
    const evening = { dateISO: "2026-12-03", minutes: 1150 };
    const starts = changeStarts({ config: DEFAULT_CONFIG, bookings: [], booking: mine, dateISO: "2026-12-03", clock: evening });
    expect(starts[0].startMin).toBe(1170);
    expect(changeDays(DEFAULT_CONFIG, noon)[0]).toBe("2026-12-03");
  });
});
