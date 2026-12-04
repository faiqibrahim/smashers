"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository } from "@/lib/data";
import { queryKeys } from "./queryKeys";

/** Whether the staff passcode gate is unlocked on this device. */
export function useStaffAuth() {
  return useQuery({
    queryKey: queryKeys.staffAuth,
    queryFn: () => getRepository().getStaffAuth(),
  });
}

/** Try a passcode; unlocks the gate on success. Returns whether it matched. */
export function useStaffLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pass: string) => {
      const ok = await getRepository().verifyStaffPass(pass);
      if (ok) await getRepository().setStaffAuth(true);
      return ok;
    },
    onSuccess: (ok) => {
      if (!ok) return;
      qc.setQueryData(queryKeys.staffAuth, true);
      // Staff see full booking details (names on the grid): re-read them.
      qc.invalidateQueries({ queryKey: queryKeys.bookings });
      qc.invalidateQueries({ queryKey: queryKeys.registrations });
    },
  });
}

export function useStaffLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => getRepository().setStaffAuth(false),
    onSuccess: () => {
      qc.setQueryData(queryKeys.staffAuth, false);
      qc.invalidateQueries({ queryKey: queryKeys.bookings });
      qc.invalidateQueries({ queryKey: queryKeys.registrations });
    },
  });
}
