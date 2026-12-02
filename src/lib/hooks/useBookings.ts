"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type NewBooking } from "@/lib/data";
import type { Booking } from "@/types";
import { queryKeys } from "./queryKeys";

/**
 * All bookings (any status). Availability is global, so the grid and the live
 * schedule read this; it refreshes every minute while the page is visible.
 */
export function useBookings() {
  return useQuery({
    queryKey: queryKeys.bookings,
    queryFn: () => getRepository().listBookings(),
    refetchInterval: 60_000,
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
