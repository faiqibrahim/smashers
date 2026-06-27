"use client";

/**
 * App-wide client providers. Currently just React Query, which backs the
 * data-access hooks (Phase 2). Mutations invalidate queries so a staff edit
 * propagates to the customer view — mirroring the design's live cross-tab sync.
 */

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
