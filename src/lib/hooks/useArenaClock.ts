"use client";

import { useSyncExternalStore } from "react";
import { arenaClock } from "@/lib/date";
import type { DateISO } from "@/types";

function subscribeToClock(onChange: () => void) {
  const id = setInterval(onChange, 30_000);
  return () => clearInterval(id);
}

// A primitive snapshot so React can compare it between reads.
const getSnapshot = () => {
  const c = arenaClock();
  return `${c.dateISO}|${c.minutes}`;
};
const getServerSnapshot = () => "";

/**
 * The arena's wall clock (Asia/Karachi date + minutes past midnight), refreshed
 * every 30 s. `null` during SSR / hydration, like `useToday`.
 */
export function useArenaClock(): { dateISO: DateISO; minutes: number } | null {
  const snap = useSyncExternalStore(subscribeToClock, getSnapshot, getServerSnapshot);
  if (!snap) return null;
  const [dateISO, minutes] = snap.split("|");
  return { dateISO, minutes: Number(minutes) };
}
