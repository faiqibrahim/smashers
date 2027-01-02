"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepository } from "@/lib/data";
import type { Config } from "@/types";
import { queryKeys } from "./queryKeys";

/** The staff-managed CMS config. Read by both surfaces. */
export function useConfig(initial?: Config | null) {
  return useQuery({
    queryKey: queryKeys.config,
    queryFn: () => getRepository().getConfig(),
    // A copy built into the page (home / Rankings): shown at once, but counted as
    // old, so the live config is fetched straight away.
    ...(initial ? { initialData: initial, initialDataUpdatedAt: 0 } : {}),
  });
}

/**
 * Persist config. Invalidates `config` so every consumer (customer site
 * included) re-reads — this is the cross-surface "staff edit → customer sees it"
 * link, mirroring the design's live sync.
 */
export function useSaveConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (config: Config) => getRepository().saveConfig(config),
    onSuccess: (config) => {
      qc.setQueryData(queryKeys.config, config);
      qc.invalidateQueries({ queryKey: queryKeys.config });
    },
  });
}
