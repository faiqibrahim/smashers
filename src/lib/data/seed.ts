/**
 * First-run seed data, ported from the design's bootstrap (one user, three
 * bookings, the default config). The design hard-coded the booking dates around
 * its frozen "today" (2026-06-27); here they are computed **relative to the real
 * today** so the sample stays a past-confirmed / past-cancelled / upcoming-
 * confirmed trio whenever the app first runs (docs/03-data-model.md, #11 obs).
 */

import type { Booking, User } from "@/types";
import { DEFAULT_CONFIG, clone } from "@/lib/config";
import { addDaysISO, todayISO } from "@/lib/date";

export const SEED_USER: User = {
  firstName: "Ali",
  lastName: "Khan",
  phone: "03001234567",
  email: "ali@example.com",
  password: null, // login is by WhatsApp code (demo: shown on screen)
};

/** The three seed bookings, dated relative to `today` (default: real today). */
export function buildSeedBookings(today = todayISO()): Booking[] {
  return [
    {
      id: "seed1",
      phone: "03001234567",
      firstName: "Ali",
      lastName: "Khan",
      tables: [1],
      dateISO: addDaysISO(today, -10),
      startMin: 1140,
      endMin: 1200,
      durLabel: "1 hr",
      session: "singles",
      total: 1000,
      status: "confirmed",
      createdAt: addDaysISO(today, -12),
    },
    {
      id: "seed2",
      phone: "03001234567",
      firstName: "Ali",
      lastName: "Khan",
      tables: [1, 2],
      dateISO: addDaysISO(today, -3),
      startMin: 1230,
      endMin: 1320,
      durLabel: "1 hr 30 min",
      session: "doubles",
      total: 4200,
      status: "cancelled",
      cancelledBy: "admin",
      createdAt: addDaysISO(today, -5),
    },
    {
      id: "seed3",
      phone: "03001234567",
      firstName: "Ali",
      lastName: "Khan",
      tables: [2],
      dateISO: addDaysISO(today, 2),
      startMin: 1200,
      endMin: 1260,
      durLabel: "1 hr",
      session: "singles",
      total: 1000,
      status: "confirmed",
      createdAt: addDaysISO(today, -1),
    },
  ];
}

/** Full first-run dataset for the local adapter. */
export function buildSeed(today = todayISO()) {
  return {
    config: clone(DEFAULT_CONFIG),
    users: [clone(SEED_USER)],
    bookings: buildSeedBookings(today),
    regs: [],
  };
}
