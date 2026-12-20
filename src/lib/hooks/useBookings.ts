"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type BookingChange, type NewBooking } from "@/lib/data";
import type { Booking } from "@/types";
import { compressImage } from "@/lib/image";
import { queryKeys } from "./queryKeys";

/**
 * All bookings (any status). Availability is global, so the grid and the live
 * schedule read this; it refreshes every minute while the page is visible
 * (`pollMs` faster, e.g. while a payment awaits approval).
 */
export function useBookings(opts: { pollMs?: number } = {}) {
  return useQuery({
    queryKey: queryKeys.bookings,
    queryFn: () => getRepository().listBookings(),
    refetchInterval: opts.pollMs ?? 60_000,
  });
}

export function useCreateBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewBooking) => getRepository().createBooking(input),
    onSettled: () =>
      qc.invalidateQueries({ queryKey: queryKeys.bookings }),
  });
}

export function useUpdateBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Booking> }) =>
      getRepository().updateBooking(id, patch),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: queryKeys.bookings }),
  });
}

/** Move the customer's own confirmed booking (same length / session / table count). */
export function useChangeBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: BookingChange }) => getRepository().changeBooking(id, change),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.bookings }),
  });
}

/** Upload the bank-transfer screenshot for a held booking. */
export function useSubmitPayment() {
  const qc = useQueryClient();
  return useMutation({
    // Shrink big phone screenshots first (upload limits, slow mobile data).
    mutationFn: async ({ id, file }: { id: string; file: File }) =>
      getRepository().submitPayment(id, await compressImage(file)),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.bookings }),
  });
}
