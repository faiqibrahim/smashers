"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { clampDraft } from "@/lib/grid";
import { SLOT_MINUTES } from "@/lib/time";

/** The booking grid's local draft state. Pricing/availability derive from this. */
/** Window event: "Book again" from My bookings → the booking section picks the same slot (client, 2026-12-28). */
export const BOOK_AGAIN_EVENT = "smashers:book-again";
export interface BookAgainDetail {
  startMin: number;
  durMin: number;
  tables: number[];
  sessionId: string;
}

export interface BookingDraftState {
  dateIndex: number;
  /** Start, in minutes after the selected day's opening time (any minute). */
  startOffset: number;
  /** Duration in 30-minute steps. */
  durSlots: number;
  selectedTables: number[];
  /** Session type id (Singles / Doubles / Mix); "" = the first configured type. */
  sessionId: string;
  confirmed: boolean;
}

/** A day's bookable window as the draft needs it. */
export interface DraftWindow {
  openMin: number;
  /** Minutes from opening to the latest booking end. */
  span: number;
}

const INITIAL: BookingDraftState = {
  dateIndex: 0,
  startOffset: 180, // 6:00 PM on a 3 PM day
  durSlots: 2, // 1 hr
  selectedTables: [1],
  sessionId: "",
  confirmed: false,
};

/**
 * The customer's last session type + length, remembered on the device (client,
 * 2027-01-02): the form starts with them next time. Saved when they pick one.
 */
const LAST_CHOICE = "smashers:last-booking-choice";
interface LastChoice {
  sessionId: string;
  durSlots: number;
}
function readLastChoice(): LastChoice | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_CHOICE) ?? "null") as Partial<LastChoice> | null;
    if (!v || typeof v.sessionId !== "string" || !Number.isInteger(v.durSlots)) return null;
    return { sessionId: v.sessionId, durSlots: Math.min(16, Math.max(1, v.durSlots!)) };
  } catch {
    return null;
  }
}

/** Apply a change to start/duration, then fit it into the day. */
function fitDraft(
  s: BookingDraftState,
  win: DraftWindow,
  startOffset: number,
  durSlots: number,
): BookingDraftState {
  return { ...s, ...clampDraft(startOffset, durSlots, win.span), confirmed: false };
}

/** Duration changes keep the start fixed and cap the length at closing time. */
function withDuration(s: BookingDraftState, win: DraftWindow, slots: number): BookingDraftState {
  const cur = fitDraft(s, win, s.startOffset, s.durSlots);
  const room = Math.floor((win.span - cur.startOffset) / SLOT_MINUTES);
  return fitDraft(cur, win, cur.startOffset, Math.max(1, Math.min(slots, room)));
}

/**
 * Booking grid interactions, ported from the design's `pickCell` / `toggleTable`
 * / `startStep` / `durStep` / `durSet` handlers, plus an exact start time
 * (`setStartMin`, e.g. 6:06 PM). `windowFor(dateIndex)` gives that day's hours
 * (days differ), used to clamp the start + duration so a booking always fits;
 * the grid view clamps too. Any change clears the `confirmed` success flag.
 */
export function useBookingDraft(windowFor: (dateIndex: number) => DraftWindow) {
  const [state, setState] = useState<BookingDraftState>(INITIAL);
  // Latest `windowFor` without re-creating every handler on each render.
  const windowRef = useRef(windowFor);
  useLayoutEffect(() => {
    windowRef.current = windowFor;
  });

  // Last time's session + length: applied right after the first paint (the page is
  // built ahead without them), unless the customer or "Book again" already chose.
  const chose = useRef(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const last = readLastChoice();
      if (!last || chose.current) return;
      setState((s) => withDuration({ ...s, sessionId: last.sessionId }, windowRef.current(s.dateIndex), last.durSlots));
    });
    return () => cancelAnimationFrame(id);
  }, []);
  useEffect(() => {
    if (!chose.current) return;
    try {
      localStorage.setItem(LAST_CHOICE, JSON.stringify({ sessionId: state.sessionId, durSlots: state.durSlots }));
    } catch {
      /* private mode */
    }
  }, [state.sessionId, state.durSlots]);

  const fit = (s: BookingDraftState, startOffset: number, durSlots: number) =>
    fitDraft(s, windowRef.current(s.dateIndex), startOffset, durSlots);

  const setDateIndex = useCallback((dateIndex: number) => {
    setState((s) => ({ ...s, dateIndex, confirmed: false }));
  }, []);

  const toggleTable = useCallback((table: number) => {
    setState((s) => ({
      ...s,
      selectedTables: s.selectedTables.includes(table)
        ? s.selectedTables.filter((t) => t !== table)
        : [...s.selectedTables, table],
      confirmed: false,
    }));
  }, []);

  // Tapping the row holding the start toggles that table; any other row sets the
  // start to that slot and selects only that table.
  const pickCell = useCallback((table: number, slot: number) => {
    setState((s) => {
      const cur = fit(s, s.startOffset, s.durSlots);
      if (slot === Math.floor(cur.startOffset / SLOT_MINUTES)) {
        return {
          ...cur,
          selectedTables: s.selectedTables.includes(table)
            ? s.selectedTables.filter((t) => t !== table)
            : [...s.selectedTables, table],
        };
      }
      // Keep the duration where possible: shorten only if it no longer fits.
      const { span } = windowRef.current(s.dateIndex);
      const start = slot * SLOT_MINUTES;
      const dur = Math.max(1, Math.min(s.durSlots, Math.floor((span - start) / SLOT_MINUTES)));
      return { ...fit(s, start, dur), selectedTables: [table] };
    });
  }, []);

  /**
   * Set an exact start time (absolute day-minutes, e.g. 1086 = 6:06 PM). Like
   * picking a cell, the start stays put and the duration shortens if it would
   * run past closing (12:30 AM, 1 hr → 12:30 – 1 AM, not 12:00 – 1 AM).
   */
  const setStartMin = useCallback((min: number, win?: DraftWindow) => {
    setState((s) => {
      // `win`: the caller's current hours, for calls made during render (the
      // ref is only refreshed after it, e.g. on the first render with the date).
      const w = win ?? windowRef.current(s.dateIndex);
      const { openMin, span } = w;
      const start = min - openMin;
      const dur = Math.max(1, Math.min(s.durSlots, Math.floor((span - start) / SLOT_MINUTES)));
      return fitDraft(s, w, start, dur);
    });
  }, []);

  // ± moves to the previous / next half-hour mark (6:06 → 6:30 / 6:00).
  const startStep = useCallback((delta: number) => {
    setState((s) => {
      const cur = fit(s, s.startOffset, s.durSlots).startOffset;
      const next =
        delta > 0
          ? (Math.floor(cur / SLOT_MINUTES) + delta) * SLOT_MINUTES
          : (Math.ceil(cur / SLOT_MINUTES) + delta) * SLOT_MINUTES;
      return fit(s, next, s.durSlots);
    });
  }, []);

  const withDur = (s: BookingDraftState, slots: number) =>
    withDuration(s, windowRef.current(s.dateIndex), slots);

  const durStep = useCallback((delta: number) => {
    chose.current = true;
    setState((s) => withDur(s, s.durSlots + delta));
  }, []);

  const durSet = useCallback((slots: number) => {
    chose.current = true;
    setState((s) => withDur(s, slots));
  }, []);

  const setSession = useCallback((sessionId: string) => {
    chose.current = true;
    setState((s) => ({ ...s, sessionId, confirmed: false }));
  }, []);

  /** "Book again": the same tables, session, start time and length on a given day. */
  const applyPreset = useCallback(
    (p: { dateIndex: number; startMin: number; durSlots: number; tables: number[]; sessionId: string }) => {
      chose.current = true; // "Book again" wins over last time's choice (and becomes it)
      setState((s) => {
        const w = windowRef.current(p.dateIndex);
        const base = { ...s, dateIndex: p.dateIndex, selectedTables: [...p.tables], sessionId: p.sessionId };
        return fitDraft(base, w, p.startMin - w.openMin, p.durSlots);
      });
    },
    [],
  );

  const setConfirmed = useCallback((confirmed: boolean) => {
    setState((s) => ({ ...s, confirmed }));
  }, []);

  return {
    ...state,
    setDateIndex,
    toggleTable,
    pickCell,
    setStartMin,
    startStep,
    durStep,
    durSet,
    setSession,
    setConfirmed,
    applyPreset,
  };
}
