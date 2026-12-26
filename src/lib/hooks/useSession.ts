"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type CodePurpose, type LoginResult, type NewUser } from "@/lib/data";
import { afterLogout } from "@/lib/credentials";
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

/** On a successful login / sign-up / reset: cache the session + refetch personal lists. */
function useApplyLogin() {
  const qc = useQueryClient();
  return (res: LoginResult) => {
    if (res.ok && res.session) {
      qc.setQueryData(queryKeys.session, res.session);
      qc.removeQueries({ queryKey: queryKeys.profile });
      qc.invalidateQueries({ queryKey: queryKeys.users });
      refetchPersonal(qc);
    }
  };
}

/** Phone + password. */
export function useLogin() {
  const apply = useApplyLogin();
  return useMutation({
    mutationFn: ({ phone, password, remember }: { phone: string; password: string; remember?: boolean }) =>
      getRepository().login(phone, password, remember),
    onSuccess: apply,
  });
}

/** Send a WhatsApp code to sign up or reset a password. */
export function useRequestCode() {
  return useMutation({
    mutationFn: ({ phone, purpose }: { phone: string; purpose: CodePurpose }) =>
      getRepository().requestCode(phone, purpose),
  });
}

/** Sign-up form + code → account created and logged in. */
export function useRegister() {
  const apply = useApplyLogin();
  return useMutation({
    mutationFn: ({ remember, ...input }: NewUser & { remember?: boolean }) =>
      getRepository().register(input, remember),
    onSuccess: apply,
  });
}

/** Forgot password: check the code. */
export function useVerifyResetCode() {
  return useMutation({
    mutationFn: ({ phone, code }: { phone: string; code: string }) => getRepository().verifyResetCode(phone, code),
  });
}

/** Forgot password: set the new password → logged in. */
export function useResetPassword() {
  const apply = useApplyLogin();
  return useMutation({
    mutationFn: ({ password, remember }: { password: string; remember?: boolean }) =>
      getRepository().resetPassword(password, remember),
    onSuccess: apply,
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await getRepository().setSession(null);
      await afterLogout();
    },
    onSuccess: () => {
      qc.setQueryData(queryKeys.session, null);
      qc.removeQueries({ queryKey: queryKeys.profile });
      refetchPersonal(qc);
    },
  });
}
