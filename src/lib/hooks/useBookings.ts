"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type NewBooking } from "@/lib/data";
import type { Booking } from "@/types";
import { queryKeys } from "./queryKeys";

/**
 * All bookings (any status). Availability is global, so both surfaces read this.
 * `pollMs` refetches on an interval (e.g. while a payment awaits approval).
 */
export function useBookings(opts: { pollMs?: number } = {}) {
  return useQuery({
    queryKey: queryKeys.bookings,
    queryFn: () => getRepository().listBookings(),
    refetchInterval: opts.pollMs ?? false,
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

/** Upload the payment screenshot for a held booking. */
export function useSubmitPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: Blob }) => getRepository().submitPayment(id, file),
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.bookings }),
  });
}
