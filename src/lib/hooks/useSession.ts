"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type LoginResult } from "@/lib/data";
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

/** Step 1: send a login code to a WhatsApp number. */
export function useRequestCode() {
  return useMutation({ mutationFn: (phone: string) => getRepository().requestLoginCode(phone) });
}

/** On a successful login (code or sign-up), cache the session + refetch personal lists. */
function useApplyLogin() {
  const qc = useQueryClient();
  return (res: LoginResult) => {
    if (res.ok && res.session) {
      qc.setQueryData(queryKeys.session, res.session);
      qc.invalidateQueries({ queryKey: queryKeys.users });
      refetchPersonal(qc);
    }
  };
}

/** Step 2: check the code. Known customers are logged in; new ones get `needsName`. */
export function useVerifyCode() {
  const apply = useApplyLogin();
  return useMutation({
    mutationFn: ({ phone, code }: { phone: string; code: string }) => getRepository().verifyLoginCode(phone, code),
    onSuccess: apply,
  });
}

/** Step 3 (new numbers only): give a name → account created and logged in. */
export function useCompleteSignup() {
  const apply = useApplyLogin();
  return useMutation({
    mutationFn: ({ firstName, lastName }: { firstName: string; lastName: string }) =>
      getRepository().completeSignup(firstName, lastName),
    onSuccess: apply,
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
