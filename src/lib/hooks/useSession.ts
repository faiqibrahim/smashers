"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type NewUser } from "@/lib/data";
import { queryKeys } from "./queryKeys";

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
      if (res.ok) qc.setQueryData(queryKeys.session, res.session);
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
      }
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => getRepository().setSession(null),
    onSuccess: () => qc.setQueryData(queryKeys.session, null),
  });
}
