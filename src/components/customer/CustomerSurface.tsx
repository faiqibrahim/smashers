"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useConfig } from "@/lib/hooks/useConfig";
import { useSession } from "@/lib/hooks/useSession";
import { DEFAULT_CONFIG } from "@/lib/config";
import { isOpenNow } from "@/lib/time";
import { ToastProvider } from "@/components/ui";
import { NoiseOverlay } from "./NoiseOverlay";
import { SiteNav } from "./SiteNav";
import { Hero } from "./Hero";
import { Marquee } from "./Marquee";
import { RatesSection } from "./RatesSection";
import { SectionPlaceholder } from "./SectionPlaceholder";
import { CTABand } from "./CTABand";
import { SiteFooter } from "./SiteFooter";

/** Re-check the open/closed status once a minute. */
function subscribeToClock(onChange: () => void) {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
}

/**
 * Customer site orchestrator. Reads the shared config + session once (React
 * Query dedupes), derives the live open/closed state from the real clock, and
 * composes the page. The booking grid and the three modals attach here in the
 * next checkpoints; the auth/account handlers are stubbed until then.
 */
export function CustomerSurface() {
  const { data: configData } = useConfig();
  const { data: sessionData } = useSession();
  const config = configData ?? DEFAULT_CONFIG;
  const session = sessionData ?? null;

  // Live open/closed state from the real clock. `useSyncExternalStore` keeps the
  // server render (default open) and client hydration in sync, then refreshes
  // each minute — the design treated this as a manual `openNow` prop.
  const getOpenNow = useCallback(() => {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    return isOpenNow(config.openFrom, config.openTo, nowMin);
  }, [config.openFrom, config.openTo]);
  const openNow = useSyncExternalStore(subscribeToClock, getOpenNow, () => true);

  return (
    <ToastProvider>
      <NoiseOverlay />
      <SiteNav openNow={openNow} session={session} />
      <main>
        <Hero config={config} />
        <Marquee />
        <RatesSection config={config} />
        <SectionPlaceholder id="booking" index="02" eyebrow="Live booking" title="Build your session." />
        <SectionPlaceholder id="events" index="03" eyebrow="What's on" title="Tournaments, leagues & nights." />
        <CTABand />
      </main>
      <SiteFooter config={config} openNow={openNow} />
    </ToastProvider>
  );
}
