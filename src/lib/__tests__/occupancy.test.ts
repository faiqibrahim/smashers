import { describe, it, expect } from "vitest";
import {
  eventOn,
  isTableAvailable,
  unavailabilityReason,
} from "@/lib/occupancy";
import { DEFAULT_CONFIG, clone } from "@/lib/config";
import type { ArenaEvent, Booking, Config, Weekday } from "@/types";

const FRI: Weekday = 5;
const MON: Weekday = 1;

// A test event: recurs Fridays, holds both tables, 19:00–22:00.
const friNightSmash: ArenaEvent = {
  id: "fri",
  title: "Friday Night",
  desc: "",
  day: "",
  month: "",
  color: "#ff5e1a",
  time: "",
  price: "",
  public: true,
  capacity: 0,
  fee: 0,
  tables: [1, 2],
  startMin: 1140,
  endMin: 1320,
  days: [5],
  dateISO: null,
};
const CFG: Config = { ...clone(DEFAULT_CONFIG), events: [friNightSmash] };

describe("eventOn", () => {
  it("recurs on listed weekdays when dateISO is null", () => {
    expect(eventOn(friNightSmash, "2026-07-03", FRI)).toBe(true);
    expect(eventOn(friNightSmash, "2026-07-06", MON)).toBe(false);
  });

  it("matches a specific dateISO and ignores weekday recurrence", () => {
    const e: ArenaEvent = { ...clone(friNightSmash), dateISO: "2026-07-10", days: [] };
    expect(eventOn(e, "2026-07-10", FRI)).toBe(true);
    expect(eventOn(e, "2026-07-03", FRI)).toBe(false);
  });

  it("never occurs when it holds no tables", () => {
    const e: ArenaEvent = { ...clone(friNightSmash), tables: [] };
    expect(eventOn(e, "2026-07-03", FRI)).toBe(false);
  });
});

function query(over: Partial<Parameters<typeof isTableAvailable>[0]> = {}) {
  return {
    config: CFG,
    bookings: [] as Booking[],
    table: 1,
    dateISO: "2026-07-06", // a Monday — no default events hold
    dow: MON,
    startMin: 1140,
    endMin: 1200,
    ...over,
  };
}

describe("unavailabilityReason / isTableAvailable", () => {
  it("is available when nothing blocks", () => {
    expect(unavailabilityReason(query())).toBeNull();
    expect(isTableAvailable(query())).toBe(true);
  });

  it("blocks when an event holds the table at an overlapping time", () => {
    // Friday 19:00–19:30, table 1 → held by Friday Night Smash (19:00–22:00)
    const q = query({ dateISO: "2026-07-03", dow: FRI, startMin: 1140, endMin: 1170 });
    expect(unavailabilityReason(q)).toBe("event");
  });

  it("does not block outside the event's time window", () => {
    // Friday 10:00–10:30 — before Friday Night Smash starts
    const q = query({ dateISO: "2026-07-03", dow: FRI, startMin: 600, endMin: 630 });
    expect(unavailabilityReason(q)).toBeNull();
  });

  it("blocks a dated maintenance only on that date; null date blocks every day", () => {
    const dated: Config = clone(CFG);
    dated.maintenance = [{ id: "m1", tables: [1], dateISO: "2026-07-06", startMin: null, endMin: null, note: "Net" }];
    expect(unavailabilityReason(query({ config: dated }))).toBe("maintenance");
    expect(
      unavailabilityReason(query({ config: dated, dateISO: "2026-07-07", dow: 2 })),
    ).toBeNull();

    const everyDay: Config = clone(CFG);
    everyDay.maintenance = [{ id: "m2", tables: [1], dateISO: null, startMin: null, endMin: null, note: "Out" }];
    expect(unavailabilityReason(query({ config: everyDay }))).toBe("maintenance");

    // A blank date (e.g. an empty staff-form field) also means "every day",
    // matching the design's `!m.dateISO`.
    const blank: Config = clone(CFG);
    blank.maintenance = [{ id: "m3", tables: [1], dateISO: "" as never, startMin: null, endMin: null, note: "Out" }];
    expect(unavailabilityReason(query({ config: blank }))).toBe("maintenance");
  });

  it("time-range closures block only their window; empty tables = all tables", () => {
    const c: Config = clone(CFG);
    // Every day, all tables, 6–8 PM.
    c.maintenance = [{ id: "m4", tables: [], dateISO: null, startMin: 1080, endMin: 1200, note: "" }];
    const at = (table: number, startMin: number, endMin: number) =>
      unavailabilityReason(query({ config: c, table, startMin, endMin }));
    expect(at(1, 1080, 1110)).toBe("maintenance");
    expect(at(2, 1170, 1230)).toBe("maintenance"); // overlaps the end
    expect(at(2, 1200, 1260)).toBeNull(); // starts exactly when it reopens
    expect(at(1, 1020, 1080)).toBeNull(); // ends exactly when it closes
    expect(at(1, 1050, 1086)).toBe("maintenance"); // odd minutes still overlap
  });

  it("blocks when a confirmed booking overlaps, but ignores cancelled / no-show", () => {
    const base: Booking = {
      id: "b1",
      phone: "0300",
      firstName: "A",
      lastName: "B",
      tables: [1],
      dateISO: "2026-07-06",
      startMin: 1170,
      endMin: 1230,
      durLabel: "1 hr",
      players: 2,
      total: 900,
      status: "confirmed",
    };
    expect(unavailabilityReason(query({ bookings: [base] }))).toBe("booking");
    expect(
      unavailabilityReason(query({ bookings: [{ ...base, status: "cancelled" }] })),
    ).toBeNull();
    expect(
      unavailabilityReason(query({ bookings: [{ ...base, status: "no-show" }] })),
    ).toBeNull();
  });

  it("ignores the booking being edited (ignoreBookingId)", () => {
    const b: Booking = {
      id: "edit-me",
      phone: "0300",
      firstName: "A",
      lastName: "B",
      tables: [1],
      dateISO: "2026-07-06",
      startMin: 1140,
      endMin: 1200,
      durLabel: "30 min",
      players: 2,
      total: 450,
      status: "confirmed",
    };
    expect(unavailabilityReason(query({ bookings: [b] }))).toBe("booking");
    expect(
      unavailabilityReason(query({ bookings: [b], ignoreBookingId: "edit-me" })),
    ).toBeNull();
  });

  it("does not block a different table", () => {
    const b: Booking = {
      id: "b2",
      phone: "0300",
      firstName: "A",
      lastName: "B",
      tables: [2],
      dateISO: "2026-07-06",
      startMin: 1140,
      endMin: 1200,
      durLabel: "30 min",
      players: 2,
      total: 450,
      status: "confirmed",
    };
    expect(unavailabilityReason(query({ bookings: [b] }))).toBeNull();
  });
});
