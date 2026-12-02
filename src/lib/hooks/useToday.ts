"use client";

import { useSyncExternalStore } from "react";
import { todayISO } from "@/lib/date";
import type { DateISO } from "@/types";

/** Re-read the clock once a minute so an open tab rolls over at midnight. */
function subscribeToClock(onChange: () => void) {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
}

const getServerSnapshot = (): DateISO | null => null;

/**
 * The real current date, hydration-safe. The customer page is statically
 * prerendered, so calling `todayISO()` during render would bake the *build*
 * date into the HTML and mismatch on any later day. During SSR and hydration
 * this returns `null`; the client then re-renders with the real date.
 */
export function useToday(): DateISO | null {
  return useSyncExternalStore(subscribeToClock, todayISO, getServerSnapshot);
}
