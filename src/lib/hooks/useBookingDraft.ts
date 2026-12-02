"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** The booking grid's local draft state. Pricing/availability derive from this. */
export interface BookingDraftState {
  dateIndex: number;
  startSlot: number;
  durSlots: number;
  selectedTables: number[];
  /** Session type id (Singles / Doubles / Mix); "" = the first configured type. */
  sessionId: string;
  confirmed: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

const INITIAL: BookingDraftState = {
  dateIndex: 0,
  startSlot: 6, // 6:00 PM on a 3 PM grid
  durSlots: 2, // 1 hr
  selectedTables: [1],
  sessionId: "",
  confirmed: false,
};

/**
 * Booking grid interactions, ported from the design's `pickCell` / `toggleTable`
 * / `startStep` / `durStep` / `durSet` handlers. `countFor(dateIndex)` gives the
 * number of slots on that day's grid (days can have different hours), used to
 * clamp the start + duration so a booking always fits; the grid view clamps too.
 * Any change clears the `confirmed` success flag, as in the design.
 */
export function useBookingDraft(countFor: (dateIndex: number) => number) {
  const [state, setState] = useState<BookingDraftState>(INITIAL);
  // Latest `countFor` without re-creating every handler on each render.
  const countRef = useRef(countFor);
  useLayoutEffect(() => {
    countRef.current = countFor;
  });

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

  // Tapping the current start row toggles that table; any other row resets the
  // start slot to it and selects only that table.
  const pickCell = useCallback((table: number, slot: number) => {
    setState((s) => {
      const max = Math.max(countRef.current(s.dateIndex), 1);
      const start = clamp(s.startSlot, 0, max - 1);
      if (slot === start) {
        return {
          ...s,
          startSlot: slot,
          selectedTables: s.selectedTables.includes(table)
            ? s.selectedTables.filter((t) => t !== table)
            : [...s.selectedTables, table],
          confirmed: false,
        };
      }
      return {
        ...s,
        startSlot: slot,
        durSlots: clamp(s.durSlots, 1, max - slot),
        selectedTables: [table],
        confirmed: false,
      };
    });
  }, []);

  const startStep = useCallback((delta: number) => {
    setState((s) => {
      const max = Math.max(countRef.current(s.dateIndex), 1);
      const dur = clamp(s.durSlots, 1, max);
      return { ...s, durSlots: dur, startSlot: clamp(clamp(s.startSlot, 0, max - dur) + delta, 0, max - dur), confirmed: false };
    });
  }, []);

  const durStep = useCallback((delta: number) => {
    setState((s) => {
      const max = Math.max(countRef.current(s.dateIndex), 1);
      const start = clamp(s.startSlot, 0, max - 1);
      return { ...s, startSlot: start, durSlots: clamp(s.durSlots + delta, 1, max - start), confirmed: false };
    });
  }, []);

  const durSet = useCallback((slots: number) => {
    setState((s) => {
      const max = Math.max(countRef.current(s.dateIndex), 1);
      const start = clamp(s.startSlot, 0, max - 1);
      return { ...s, startSlot: start, durSlots: clamp(slots, 1, max - start), confirmed: false };
    });
  }, []);

  const setSession = useCallback((sessionId: string) => {
    setState((s) => ({ ...s, sessionId, confirmed: false }));
  }, []);

  const setConfirmed = useCallback((confirmed: boolean) => {
    setState((s) => ({ ...s, confirmed }));
  }, []);

  return {
    ...state,
    setDateIndex,
    toggleTable,
    pickCell,
    startStep,
    durStep,
    durSet,
    setSession,
    setConfirmed,
  };
}
