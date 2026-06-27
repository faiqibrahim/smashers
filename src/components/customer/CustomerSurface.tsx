"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useConfig } from "@/lib/hooks/useConfig";
import { useSession } from "@/lib/hooks/useSession";
import { DEFAULT_CONFIG } from "@/lib/config";
import { isOpenNow } from "@/lib/time";
import { ToastProvider, useToast } from "@/components/ui";
import { NoiseOverlay } from "./NoiseOverlay";
import { SiteNav } from "./SiteNav";
import { Hero } from "./Hero";
import { Marquee } from "./Marquee";
import { RatesSection } from "./RatesSection";
import { SectionPlaceholder } from "./SectionPlaceholder";
import { CTABand } from "./CTABand";
import { SiteFooter } from "./SiteFooter";
import { BookingSection } from "./booking/BookingSection";

/** Re-check the open/closed status once a minute. */
function subscribeToClock(onChange: () => void) {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
}

/**
 * Customer site orchestrator. The `ToastProvider` wraps the body so feature
 * components can raise toasts; the actual page lives in `CustomerContent`.
 */
export function CustomerSurface() {
  return (
    <ToastProvider>
      <CustomerContent />
    </ToastProvider>
  );
}

function CustomerContent() {
  const { data: configData } = useConfig();
  const { data: sessionData } = useSession();
  const config = configData ?? DEFAULT_CONFIG;
  const session = sessionData ?? null;
  const { toast } = useToast();

  // Live open/closed state from the real clock. `useSyncExternalStore` keeps the
  // server render (default open) and client hydration in sync, then refreshes
  // each minute — the design treated this as a manual `openNow` prop.
  const getOpenNow = useCallback(() => {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    return isOpenNow(config.openFrom, config.openTo, nowMin);
  }, [config.openFrom, config.openTo]);
  const openNow = useSyncExternalStore(subscribeToClock, getOpenNow, () => true);

  // Placeholder handlers until the modals land in checkpoint 3.
  const handleConfirm = () =>
    toast("Booking confirmation opens in the next step", "info");
  const handleAccount = () => toast("Your account view is coming next", "info");

  return (
    <>
      <NoiseOverlay />
      <SiteNav openNow={openNow} session={session} onAccount={handleAccount} onLogin={handleAccount} />
      <main>
        <Hero config={config} />
        <Marquee />
        <RatesSection config={config} />
        <BookingSection
          config={config}
          isUser={!!session}
          onConfirm={handleConfirm}
          onViewBookings={handleAccount}
        />
        <SectionPlaceholder id="events" index="03" eyebrow="What's on" title="Tournaments, leagues & nights." />
        <CTABand />
      </main>
      <SiteFooter config={config} openNow={openNow} />
    </>
  );
}
