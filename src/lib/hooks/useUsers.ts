"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository } from "@/lib/data";
import type { User } from "@/types";
import { queryKeys } from "./queryKeys";

/** All users (members + walk-ins). Used by the staff Customers section. */
export function useUsers() {
  return useQuery({
    queryKey: queryKeys.users,
    queryFn: () => getRepository().listUsers(),
  });
}

/** Upsert a user by phone (walk-in creation, staff customer edit). */
export function useSaveUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (user: User) => getRepository().saveUser(user),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.users }),
  });
}
