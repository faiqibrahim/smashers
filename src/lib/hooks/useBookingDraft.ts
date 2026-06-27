"use client";

import { useCallback, useState } from "react";

/** The booking grid's local draft state. Pricing/availability derive from this. */
export interface BookingDraftState {
  dateIndex: number;
  startSlot: number;
  durSlots: number;
  selectedTables: number[];
  players: number;
  confirmed: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

const INITIAL: BookingDraftState = {
  dateIndex: 0,
  startSlot: 18, // 6:00 PM on a 9 AM grid
  durSlots: 2, // 1 hr
  selectedTables: [6],
  players: 2,
  confirmed: false,
};

/**
 * Booking grid interactions, ported from the design's `pickCell` / `toggleTable`
 * / `startStep` / `durStep` / `durSet` handlers. `count` is the number of slots
 * (`slotCount`) used to clamp the start + duration so a booking always fits the
 * grid. Any change clears the `confirmed` success flag, as in the design.
 */
export function useBookingDraft(count: number) {
  const [state, setState] = useState<BookingDraftState>(INITIAL);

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
      if (slot === s.startSlot) {
        return {
          ...s,
          selectedTables: s.selectedTables.includes(table)
            ? s.selectedTables.filter((t) => t !== table)
            : [...s.selectedTables, table],
          confirmed: false,
        };
      }
      return {
        ...s,
        startSlot: slot,
        durSlots: Math.min(s.durSlots, count - slot),
        selectedTables: [table],
        confirmed: false,
      };
    });
  }, [count]);

  const startStep = useCallback((delta: number) => {
    setState((s) => ({
      ...s,
      startSlot: clamp(s.startSlot + delta, 0, count - s.durSlots),
      confirmed: false,
    }));
  }, [count]);

  const durStep = useCallback((delta: number) => {
    setState((s) => ({
      ...s,
      durSlots: clamp(s.durSlots + delta, 1, count - s.startSlot),
      confirmed: false,
    }));
  }, [count]);

  const durSet = useCallback((slots: number) => {
    setState((s) => ({
      ...s,
      durSlots: clamp(slots, 1, count - s.startSlot),
      confirmed: false,
    }));
  }, [count]);

  const incPlayers = useCallback(() => {
    setState((s) => ({ ...s, players: Math.min(4, s.players + 1) }));
  }, []);

  const decPlayers = useCallback(() => {
    setState((s) => ({ ...s, players: Math.max(1, s.players - 1) }));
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
    incPlayers,
    decPlayers,
    setConfirmed,
  };
}
