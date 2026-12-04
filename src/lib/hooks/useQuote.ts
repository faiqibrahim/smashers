"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getRepository } from "@/lib/data";
import type { QuoteRequest } from "@/lib/data/types";

/**
 * The server's price for a booking / event days, with the best discount the
 * logged-in customer gets (deals, promo code, membership). `null` = don't ask.
 */
export function useQuote(request: QuoteRequest | null) {
  return useQuery({
    queryKey: ["quote", request],
    queryFn: () => getRepository().quote(request!),
    enabled: !!request,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: false,
  });
}
