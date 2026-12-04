import { describe, it, expect } from "vitest";
import { buildLiveBoard } from "@/lib/schedule";
import { DEFAULT_CONFIG } from "@/lib/config";
import type { Booking } from "@/types";

const MON = "2026-12-07"; // Monday
const SAT = "2026-12-12"; // Saturday (Group Training 5–7 PM holds both tables)

function booking(over: Partial<Booking>): Booking {
  return {
    id: "b",
    phone: "",
    firstName: "",
    lastName: "",
    tables: [1],
    dateISO: MON,
    startMin: 1080,
    endMin: 1140,
    durLabel: "1 hr",
    session: "doubles",
    total: 0,
    status: "confirmed",
    ...over,
  };
}

describe("buildLiveBoard", () => {
  it("shows a table in play, the other free until its next booking", () => {
    const board = buildLiveBoard({
      config: DEFAULT_CONFIG,
      bookings: [
        booking({ id: "now", tables: [1], startMin: 1080, endMin: 1140, firstName: "Ali", lastName: "Khan" }),
        booking({ id: "later", tables: [2], startMin: 1200, endMin: 1260, session: "singles", firstName: "Sara", lastName: "Ahmed" }),
      ],
      clock: { dateISO: MON, minutes: 1100 }, // 6:20 PM
    });
    expect(board.open).toBe(true);
    expect(board.tables[0]).toMatchObject({ name: "DC203", state: "playing", detail: "Ali Khan until 7:00 PM" });
    expect(board.tables[1]).toMatchObject({ state: "free", detail: "Free until 8:00 PM" });
    const bookingsOnly = board.upcoming.filter((u) => u.kind === "booking");
    expect(bookingsOnly.map((u) => u.key)).toEqual(["later"]);
    expect(board.upcoming[0].key).toBe("later"); // soonest first
    expect(board.upcoming[0]).toMatchObject({ day: "Today", label: "Singles", tables: "Apollo Onyx 2", who: "Sara Ahmed" });
  });

  it("ignores bookings on tables that no longer exist", () => {
    const board = buildLiveBoard({
      config: DEFAULT_CONFIG,
      bookings: [booking({ id: "old", tables: [6], startMin: 1200, endMin: 1260 })],
      clock: { dateISO: MON, minutes: 1100 },
    });
    expect(board.upcoming.filter((u) => u.kind === "booking")).toEqual([]);
  });

  it("ignores old bookings outside the day's opening hours", () => {
    const board = buildLiveBoard({
      config: DEFAULT_CONFIG,
      bookings: [booking({ id: "am", dateISO: "2026-12-08", startMin: 540, endMin: 600 })],
      clock: { dateISO: MON, minutes: 1100 },
    });
    expect(board.upcoming.filter((u) => u.kind === "booking")).toEqual([]);
  });

  it("ignores cancelled bookings", () => {
    const board = buildLiveBoard({
      config: DEFAULT_CONFIG,
      bookings: [booking({ status: "cancelled" })],
      clock: { dateISO: MON, minutes: 1100 },
    });
    expect(board.tables[0].state).toBe("free");
  });

  it("shows event holds as live and upcoming", () => {
    const during = buildLiveBoard({ config: DEFAULT_CONFIG, bookings: [], clock: { dateISO: SAT, minutes: 1050 } });
    expect(during.tables.every((t) => t.state === "event")).toBe(true);
    expect(during.tables[0].detail).toBe("Group Training until 7:00 PM");

    const friday = buildLiveBoard({ config: DEFAULT_CONFIG, bookings: [], clock: { dateISO: "2026-12-11", minutes: 1000 } });
    const next = friday.upcoming.find((u) => u.kind === "event");
    expect(next).toMatchObject({ day: "Tomorrow", label: "Group Training", tables: "Both tables" });
  });

  it("is closed outside opening hours, and counts after-midnight play as last night", () => {
    const morning = buildLiveBoard({ config: DEFAULT_CONFIG, bookings: [], clock: { dateISO: MON, minutes: 600 } });
    expect(morning.open).toBe(false);
    expect(morning.tables[0].state).toBe("closed");

    // Friday's 1:00–2:00 AM booking is live at Saturday 1:30 AM.
    const late = buildLiveBoard({
      config: DEFAULT_CONFIG,
      bookings: [booking({ dateISO: "2026-12-11", startMin: 1500, endMin: 1560 })],
      clock: { dateISO: SAT, minutes: 90 },
    });
    expect(late.open).toBe(true);
    expect(late.tables[0]).toMatchObject({ state: "playing", detail: "Booked until 2:00 AM" });
  });
});

describe("buildLiveBoard — closures", () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.maintenance = [{ id: "m1", tables: [1], dateISO: MON, startMin: 1080, endMin: 1200, note: "Re-netting" }];

  it("shows a closed table with its reopening time and lists the closure", () => {
    const board = buildLiveBoard({ config: cfg, bookings: [], clock: { dateISO: MON, minutes: 1110 } });
    expect(board.tables[0]).toMatchObject({ state: "blocked", detail: "Closed until 8:00 PM" });
    expect(board.tables[1].state).toBe("free");
    const before = buildLiveBoard({ config: cfg, bookings: [], clock: { dateISO: MON, minutes: 960 } });
    expect(before.tables[0]).toMatchObject({ state: "free", detail: "Free until 6:00 PM" });
    expect(before.upcoming[0]).toMatchObject({ kind: "closure", time: "6:00 PM – 8:00 PM", label: "Re-netting", tables: "DC203" });
  });

  it("a whole-day closure of every table says Closed today", () => {
    const c = structuredClone(DEFAULT_CONFIG);
    c.maintenance = [{ id: "m2", tables: [], dateISO: MON, startMin: null, endMin: null, note: "" }];
    const board = buildLiveBoard({ config: c, bookings: [], clock: { dateISO: MON, minutes: 1110 } });
    expect(board.tables.map((t) => t.detail)).toEqual(["Closed today", "Closed today"]);
  });

  it("shows exact booking minutes", () => {
    const board = buildLiveBoard({
      config: DEFAULT_CONFIG,
      bookings: [booking({ startMin: 1086, endMin: 1176 })],
      clock: { dateISO: MON, minutes: 960 },
    });
    expect(board.upcoming[0].time).toBe("6:06 PM – 7:36 PM");
  });
});
