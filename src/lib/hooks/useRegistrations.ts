"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository, type NewRegistration } from "@/lib/data";
import type { Registration } from "@/types";
import { compressImage } from "@/lib/image";
import { queryKeys } from "./queryKeys";

/** Event registrations. `pollMs` while one awaits approval, so its status stays live. */
export function useRegistrations(opts: { pollMs?: number } = {}) {
  return useQuery({
    queryKey: queryKeys.registrations,
    queryFn: () => getRepository().listRegistrations(),
    refetchInterval: opts.pollMs,
  });
}

export function useCreateRegistration() {
  const qc = useQueryClient();
  return useMutation({
    // Paid registrations carry the payment screenshot (shrunk first).
    mutationFn: async ({ file, ...input }: NewRegistration & { file?: File }) =>
      getRepository().createRegistration(input, file ? await compressImage(file) : undefined),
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
