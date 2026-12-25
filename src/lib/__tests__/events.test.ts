import { describe, expect, it } from "vitest";
import type { ArenaEvent, Booking, Registration, Session } from "@/types";
import {
  bookingTitle,
  buildAccountView,
  buildEventsView,
  eventBadge,
  eventOccurrences,
  eventPriceLabel,
  isoLabel,
  regDayOptions,
  registrationTotal,
  spotsLeft,
} from "@/lib/events";
import { DEFAULT_CONFIG } from "@/lib/config";

const EVENTS: ArenaEvent[] = [
  {
    id: "e1", title: "Friday Night Smash", desc: "Knockout.", day: "03", month: "JUL",
    color: "#ff5e1a", time: "FRI · 7PM", price: "Rs 500", public: true, capacity: 2,
    tables: [1, 2], startMin: 1140, endMin: 1320, days: [5], dateISO: null, fee: 0,
  },
  {
    id: "e2", title: "Corporate League", desc: "Teams.", day: "12", month: "JUL",
    color: "#2f86d8", time: "SAT · 5PM", price: "Team", public: false, capacity: 0,
    tables: [1], startMin: 1020, endMin: 1140, days: [6], dateISO: null, fee: 0,
  },
  {
    id: "e3", title: "Ladies' Night", desc: "Round robin.", day: "18", month: "JUL",
    color: "#7b2ff7", time: "THU · 6PM", price: "Free", public: true, capacity: 0,
    tables: [5], startMin: 1080, endMin: 1260, days: [4], dateISO: null, fee: 0,
  },
];

const SESSION: Session = { role: "user", phone: "0300", firstName: "Ali", lastName: "Khan" };

function reg(over: Partial<Registration>): Registration {
  return { id: "r", phone: "0300", name: "Ali Khan", eventName: "e1", createdAt: "2026-06-20", status: "confirmed", ...over };
}

describe("bookingTitle", () => {
  it("uses table names when known, else numbers", () => {
    expect(bookingTitle([2], DEFAULT_CONFIG.tableList)).toBe("Apollo Onyx 2");
    expect(bookingTitle([2, 1], DEFAULT_CONFIG.tableList)).toBe("DC203 + Apollo Onyx 2");
    expect(bookingTitle([3])).toBe("Table 03");
  });
});

describe("eventBadge", () => {
  const base = EVENTS[0];
  it("prefers explicit day/month", () => {
    expect(eventBadge(base)).toEqual({ day: "03", month: "JUL" });
  });
  it("derives the date of a dated event", () => {
    expect(eventBadge({ ...base, day: "", month: "", dateISO: "2026-12-20" })).toEqual({ day: "20", month: "DEC" });
  });
  it("shows the weekdays of a weekly event, Monday first", () => {
    expect(eventBadge({ ...base, day: "", month: "", days: [0, 6] })).toEqual({ day: "SAT", month: "& SUN" });
    expect(eventBadge({ ...base, day: "", month: "", days: [5] })).toEqual({ day: "FRI", month: "WEEKLY" });
  });
});

describe("isoLabel", () => {
  it("renders a compact day/date/month label", () => {
    expect(isoLabel("2026-06-30")).toBe("Tue 30 Jun");
  });
});

describe("buildEventsView", () => {
  it("invite-only events are teams-only with no registration", () => {
    const [, corp] = buildEventsView({ events: EVENTS, registrations: [], session: null });
    expect(corp.state).toBe("teams");
    expect(corp.tag).toBe("INVITE ONLY");
    expect(corp.tagPublic).toBe(false);
    expect(corp.regNote).toBe("Invite / teams only");
    expect(corp.canRegister).toBe(false);
  });

  it("public, uncapped events are always open", () => {
    const ladies = buildEventsView({ events: EVENTS, registrations: [], session: null })[2];
    expect(ladies.regNote).toBe("Open registration");
    expect(ladies.btnLabel).toBe("Register");
    expect(ladies.canRegister).toBe(true);
  });

  it("counts confirmed registrations by event id and sells out at capacity", () => {
    const regs = [reg({ id: "a", phone: "0300" }), reg({ id: "b", phone: "0999" })];
    const smash = buildEventsView({ events: EVENTS, registrations: regs, session: null })[0];
    expect(smash.state).toBe("soldout");
    expect(smash.regNote).toBe("Sold out");
    expect(smash.canRegister).toBe(false);
  });

  it("ignores cancelled registrations in the capacity count", () => {
    const regs = [reg({ id: "a", phone: "0300", status: "cancelled" }), reg({ id: "b", phone: "0999" })];
    const smash = buildEventsView({ events: EVENTS, registrations: regs, session: null })[0];
    expect(smash.regNote).toBe("1 of 2 spots left");
    expect(smash.state).toBe("register");
  });

  it("marks the current user's own registration as Registered", () => {
    const smash = buildEventsView({ events: EVENTS, registrations: [reg({})], session: SESSION })[0];
    expect(smash.state).toBe("registered");
    expect(smash.btnLabel).toBe("Registered ✓");
    expect(smash.canRegister).toBe(false);
  });
});

describe("buildAccountView", () => {
  const today = "2026-06-28";
  function booking(over: Partial<Booking>): Booking {
    return {
      id: "b", phone: "0300", firstName: "Ali", lastName: "Khan", tables: [4],
      dateISO: today, startMin: 1080, endMin: 1140, durLabel: "1 hr", players: 2,
      total: 900, status: "confirmed", ...over,
    };
  }

  it("returns empty sections when logged out", () => {
    const v = buildAccountView({ bookings: [booking({})], registrations: [reg({})], events: EVENTS, session: null, today });
    expect(v).toEqual({ upcoming: [], past: [], regs: [], stats: { sessions: 0, hours: 0, spent: 0 } });
  });

  it("upcoming = confirmed and not yet over (soonest first); history = the rest (newest first)", () => {
    const bookings = [
      booking({ id: "future", dateISO: "2026-07-02", session: "doubles", deal: "WELCOME10 · 10% off" }),
      booking({ id: "today-later", dateISO: today, startMin: 1200, endMin: 1260 }),
      booking({ id: "today-done", dateISO: today, startMin: 960, endMin: 1020 }),
      booking({ id: "old", dateISO: "2026-06-10", total: 1500, startMin: 1080, endMin: 1170 }),
      booking({ id: "cx", dateISO: "2026-07-05", status: "cancelled", cancelledBy: "admin" }),
      booking({ id: "ns", dateISO: "2026-06-01", status: "no-show" }),
    ];
    const sessions = DEFAULT_CONFIG.pricing.sessions;
    // 6:00 PM on the 28th.
    const v = buildAccountView({ bookings, registrations: [], events: EVENTS, session: SESSION, today, nowMin: 1080, sessions });
    expect(v.upcoming.map((r) => r.id)).toEqual(["today-later", "future"]);
    expect(v.past.map((r) => [r.id, r.statusLabel])).toEqual([
      ["cx", "Cancelled by staff"],
      ["today-done", "Completed"],
      ["old", "Completed"],
      ["ns", "No-show"],
    ]);
    expect(v.upcoming.every((r) => r.canCancel)).toBe(true);
    expect(v.past.some((r) => r.canCancel)).toBe(false);
    const f = v.upcoming[1];
    expect(f).toMatchObject({ session: "Doubles", duration: "1 hr", deal: "WELCOME10 · 10% off", total: "Rs 900" });
    expect(v.stats).toEqual({ sessions: 2, hours: 2.5, spent: 2400 });
  });

  it("upcoming and registrations list the most recently made first (pending ones included)", () => {
    const t0 = Date.UTC(2026, 5, 20, 10, 0);
    const bookings = [
      booking({ id: `b${t0}-aaa`, dateISO: "2026-07-01" }), // made first, plays later
      booking({ id: `b${t0 + 3_600_000}-bbb`, dateISO: "2026-06-29", status: "held" }), // made last
      booking({ id: `b${t0 + 60_000}-ccc`, dateISO: "2026-06-30", status: "awaiting" }),
    ];
    const regs = [
      reg({ id: `r${t0}`, phone: SESSION.phone }),
      reg({ id: `r${t0 + 120_000}`, phone: SESSION.phone, status: "awaiting" }),
    ];
    const v = buildAccountView({ bookings, registrations: regs, events: EVENTS, session: SESSION, today, nowMin: 1080 });
    expect(v.upcoming.map((r) => r.id)).toEqual([`b${t0 + 3_600_000}-bbb`, `b${t0 + 60_000}-ccc`, `b${t0}-aaa`]);
    expect(v.regs.map((r) => r.id)).toEqual([`r${t0 + 120_000}`, `r${t0}`]);
  });

  it("online cancellation closes 1 h 30 min before the start (the button then explains why)", () => {
    const soon = booking({ id: "soon", dateISO: today, startMin: 1140, endMin: 1200 }); // 7:00 PM, 60 min away
    const later = booking({ id: "later", dateISO: today, startMin: 1170, endMin: 1230 }); // 7:30 PM, exactly 90 min
    const v = buildAccountView({ bookings: [soon, later], registrations: [], events: EVENTS, session: SESSION, today, nowMin: 1080 });
    const byId = Object.fromEntries(v.upcoming.map((r) => [r.id, r]));
    expect(byId.soon).toMatchObject({ canCancel: false, cancelBlocked: true });
    expect(byId.soon.cancelNote).toMatch(/closes 1 hr 30 min before/);
    expect(byId.later).toMatchObject({ canCancel: true, cancelBlocked: false, cancelNote: "" });
    const v2 = buildAccountView({ bookings: [soon], registrations: [], events: EVENTS, session: SESSION, today, nowMin: 1080, cancelCutoff: 15 });
    expect(v2.upcoming[0].canCancel).toBe(true);
  });

  it("a session past midnight stays upcoming until it ends", () => {
    const late = booking({ id: "late", dateISO: "2026-06-27", startMin: 1470, endMin: 1530 }); // 12:30–1:30 AM on the 28th
    const at1am = buildAccountView({ bookings: [late], registrations: [], events: EVENTS, session: SESSION, today, nowMin: 60 });
    expect(at1am.upcoming.map((r) => r.id)).toEqual(["late"]);
    const at2am = buildAccountView({ bookings: [late], registrations: [], events: EVENTS, session: SESSION, today, nowMin: 120 });
    expect(at2am.past[0].statusLabel).toBe("Completed");
  });

  it("resolves registration titles from event ids", () => {
    const v = buildAccountView({
      bookings: [], registrations: [reg({ eventName: "e3" }), reg({ id: "x", eventName: "gone" })],
      events: EVENTS, session: SESSION, today,
    });
    expect(v.regs.map((r) => r.name)).toEqual(["Ladies' Night", "gone"]);
  });
});

describe("registration by day", () => {
  const GT = DEFAULT_CONFIG.events.find((e) => e.id === "group-training")!; // Sat & Sun, Rs 2,500
  const FRI = "2026-12-04";
  const r = (over: Partial<Registration>): Registration => ({
    id: "r", phone: "0300", name: "A", eventName: GT.id, createdAt: FRI, status: "confirmed", ...over,
  });

  it("lists the next event days (14-day look-ahead, max 4)", () => {
    expect(eventOccurrences(GT, FRI)).toEqual(["2026-12-05", "2026-12-06", "2026-12-12", "2026-12-13"]);
    expect(eventOccurrences(GT, "2026-12-06")[0]).toBe("2026-12-06"); // today counts
    const oneOff = { ...GT, dateISO: "2026-12-20" };
    expect(eventOccurrences(oneOff, FRI)).toEqual(["2026-12-20"]);
    expect(eventOccurrences(oneOff, "2026-12-21")).toEqual([]);
    // Events without held tables (Ranking League) still have days.
    const league = DEFAULT_CONFIG.events.find((e) => e.id === "ranking-league")!;
    expect(eventOccurrences(league, FRI)).toHaveLength(4);
  });

  it("bills fee × days and derives the price label from fee", () => {
    expect(registrationTotal(GT, 1)).toBe(2500);
    expect(registrationTotal(GT, 2)).toBe(5000);
    expect(registrationTotal({ ...GT, fee: 0 }, 3)).toBe(0);
    expect(eventPriceLabel(GT)).toBe("Rs 2,500 / day");
    expect(eventPriceLabel({ ...GT, price: "Rs 2,500 / player" })).toBe("Rs 2,500 / player");
    expect(eventPriceLabel({ ...GT, fee: 0 })).toBe("");
  });

  it("counts capacity per day; undated legacy registrations count for every day", () => {
    const capped = { ...GT, capacity: 2 };
    const regs = [r({ dates: ["2026-12-05"] }), r({ phone: "0311" }), r({ dates: ["2026-12-06"], status: "cancelled" })];
    expect(spotsLeft(capped, regs, "2026-12-05")).toBe(0);
    expect(spotsLeft(capped, regs, "2026-12-06")).toBe(1);
    expect(spotsLeft(GT, regs, "2026-12-05")).toBe(Infinity);
    const opts = regDayOptions({ event: capped, registrations: [r({ dates: ["2026-12-05"] })], phone: "0300", today: FRI });
    expect(opts[0]).toMatchObject({ label: "Sat 5 Dec", registered: true, full: false, note: "Registered" });
    expect(opts[1]).toMatchObject({ label: "Sun 6 Dec", registered: false, note: "2 left" });
  });

  it("the card says Registered only once every offered day is booked", () => {
    const view = (regs: Registration[]) =>
      buildEventsView({ events: [GT], registrations: regs, session: SESSION, today: FRI })[0];
    expect(view([r({ dates: ["2026-12-05"] })]).state).toBe("register");
    expect(view([r({ dates: ["2026-12-05", "2026-12-06", "2026-12-12", "2026-12-13"] })]).state).toBe("registered");
    // A legacy undated registration covers only the week it was made in — not every later day.
    expect(view([r({})]).state).toBe("register");
    expect(regDayOptions({ event: GT, registrations: [r({})], phone: "0300", today: FRI }).map((o) => o.registered))
      .toEqual([true, true, false, false]);
  });

  it("registration stays open on the day until the event starts (5 PM)", () => {
    const SAT = "2026-12-05";
    expect(eventOccurrences(GT, SAT, undefined, undefined, 16 * 60 + 59)[0]).toBe(SAT);
    expect(eventOccurrences(GT, SAT, undefined, undefined, 17 * 60)[0]).toBe("2026-12-06");
    const oneOff = { ...GT, dateISO: SAT };
    expect(eventOccurrences(oneOff, SAT, undefined, undefined, 9 * 60)).toEqual([SAT]);
    expect(eventOccurrences(oneOff, SAT, undefined, undefined, 18 * 60)).toEqual([]);
  });

  it("each event keeps its own Registered state (two leagues on different dates)", () => {
    const a = { ...GT, id: "league-jan", dateISO: "2026-12-12" };
    const b = { ...GT, id: "league-feb", dateISO: "2026-12-19" };
    const cards = buildEventsView({
      events: [a, b],
      registrations: [r({ eventName: "league-jan", dates: ["2026-12-12"] })],
      session: SESSION,
      today: FRI,
    });
    expect(cards.map((c) => c.state)).toEqual(["registered", "register"]);
  });

  it("cancelling closes when the event day arrives", () => {
    const v = (today: string, nowMin: number) =>
      buildAccountView({
        bookings: [],
        registrations: [r({ dates: ["2026-12-05"], total: 2500 })],
        events: [GT],
        session: SESSION,
        today,
        nowMin,
      }).regs[0];
    expect(v("2026-12-04", 23 * 60 + 59)).toMatchObject({ canCancel: true, cancelBlocked: false }); // Fri 11:59 PM
    expect(v("2026-12-05", 9 * 60)).toMatchObject({ canCancel: false, cancelBlocked: true }); // Sat 9 AM, the event day
  });

  it("account view shows the days and total", () => {
    const v = buildAccountView({
      bookings: [],
      registrations: [r({ dates: ["2026-12-05", "2026-12-06"], total: 5000 })],
      events: [GT],
      session: SESSION,
      today: FRI,
    });
    expect(v.regs[0]).toMatchObject({ name: "Group Training", dates: "Sat 5 Dec · Sun 6 Dec", total: "Rs 5,000" });
  });
});

describe("catalog: past and started one-off events", () => {
  const base = {
    id: "wed", title: "Wednesday League", desc: "", color: "#ff5e1a", time: "", price: "", public: true,
    capacity: 12, fee: 700, startMin: 22 * 60, endMin: 24 * 60, tables: [0], days: [],
  } as unknown as import("@/types").ArenaEvent;
  it("drops a dated event once its day has passed", () => {
    const vm = buildEventsView({ events: [{ ...base, dateISO: "2026-12-23" }], registrations: [], session: null, today: "2026-12-25", nowMin: 600 });
    expect(vm).toHaveLength(0);
  });
  it("shows 'Registration closed' on the day after the start", () => {
    const [vm] = buildEventsView({ events: [{ ...base, dateISO: "2026-12-25" }], registrations: [], session: null, today: "2026-12-25", nowMin: 22 * 60 + 5 });
    expect(vm.state).toBe("closed");
    expect(vm.canRegister).toBe(false);
    expect(vm.btnLabel).toBe("Registration closed");
  });
});
