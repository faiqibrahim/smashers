"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type NewRegistration } from "@/lib/data";
import type { Registration } from "@/types";
import { queryKeys } from "./queryKeys";

/** Event registrations. Created by customers, read by both surfaces. */
export function useRegistrations() {
  return useQuery({
    queryKey: queryKeys.registrations,
    queryFn: () => getRepository().listRegistrations(),
  });
}

export function useCreateRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewRegistration) =>
      getRepository().createRegistration(input),
    onSettled: () =>
      qc.invalidateQueries({ queryKey: queryKeys.registrations }),
  });
}

export function useUpdateRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<Registration>;
    }) => getRepository().updateRegistration(id, patch),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: queryKeys.registrations }),
  });
}
