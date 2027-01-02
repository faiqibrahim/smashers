"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type ProfileUpdate } from "@/lib/data";
import { queryKeys } from "./queryKeys";

/** The logged-in customer's own profile (fetched only while `enabled`, e.g. the Profile tab is open). */
export function useProfile(enabled = true) {
  return useQuery({
    queryKey: queryKeys.profile,
    queryFn: () => getRepository().getProfile(),
    enabled,
  });
}

/** Save name / email; the header name updates from the refreshed session. */
export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (update: ProfileUpdate) => getRepository().updateProfile(update),
    onSuccess: (res) => {
      if (res.profile) qc.setQueryData(queryKeys.profile, res.profile);
      if (res.session) qc.setQueryData(queryKeys.session, res.session);
    },
  });
}

/** Change the password (current + new). */
export function useChangePassword() {
  return useMutation({
    mutationFn: ({ current, next }: { current: string; next: string }) =>
      getRepository().changePassword(current, next),
  });
}
