"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type NewUser } from "@/lib/data";
import { queryKeys } from "./queryKeys";

/**
 * With the API backend, bookings/registrations are redacted per caller, so a
 * session change must refetch them (harmless for the local adapter).
 */
function refetchPersonal(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: queryKeys.bookings });
  qc.invalidateQueries({ queryKey: queryKeys.registrations });
}

/** The logged-in customer (or `null`). */
export function useSession() {
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: () => getRepository().getSession(),
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ phone, password }: { phone: string; password: string }) =>
      getRepository().login(phone, password),
    onSuccess: (res) => {
      if (res.ok) {
        qc.setQueryData(queryKeys.session, res.session);
        refetchPersonal(qc);
      }
    },
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewUser) => getRepository().register(input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.setQueryData(queryKeys.session, res.session);
        qc.invalidateQueries({ queryKey: queryKeys.users });
        refetchPersonal(qc);
      }
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => getRepository().setSession(null),
    onSuccess: () => {
      qc.setQueryData(queryKeys.session, null);
      refetchPersonal(qc);
    },
  });
}

/** Forgot password, step 1: send a reset code by WhatsApp. */
export function useRequestReset() {
  return useMutation({
    mutationFn: (phone: string) => getRepository().requestPasswordReset(phone),
  });
}

/** Forgot password, step 2: code + new password → logged in. */
export function useResetPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ phone, code, password }: { phone: string; code: string; password: string }) =>
      getRepository().resetPassword(phone, code, password),
    onSuccess: (res) => {
      if (res.ok) {
        qc.setQueryData(queryKeys.session, res.session);
        refetchPersonal(qc);
      }
    },
  });
}
