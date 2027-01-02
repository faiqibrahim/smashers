"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository } from "@/lib/data";
import { queryKeys } from "./queryKeys";
import type { LeagueBoard } from "@/types";

/** The Leagues page: overall ranking + every league's standings. */
export function useLeagues(initial?: LeagueBoard | null) {
  return useQuery({
    queryKey: queryKeys.leagues,
    queryFn: () => getRepository().getLeagues(),
    staleTime: 60_000,
    // Built into the Rankings page: shown at once, refreshed straight away.
    ...(initial ? { initialData: initial, initialDataUpdatedAt: 0 } : {}),
  });
}

/** Upload / replace / remove the profile picture; rankings refresh with it. */
export function useProfilePhoto() {
  const qc = useQueryClient();
  const done = (profile: Awaited<ReturnType<ReturnType<typeof getRepository>["uploadPhoto"]>>) => {
    qc.setQueryData(queryKeys.profile, profile);
    void qc.invalidateQueries({ queryKey: queryKeys.leagues });
  };
  const upload = useMutation({ mutationFn: (file: Blob) => getRepository().uploadPhoto(file), onSuccess: done });
  const remove = useMutation({ mutationFn: () => getRepository().removePhoto(), onSuccess: done });
  return { upload, remove };
}
