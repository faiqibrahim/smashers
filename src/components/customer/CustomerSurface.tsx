"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useConfig } from "@/lib/hooks/useConfig";
import { useSession } from "@/lib/hooks/useSession";
import { useStaffAuth, useStaffLogout } from "@/lib/hooks/useStaffAuth";
import { DEFAULT_CONFIG } from "@/lib/config";
import { isOpenAt } from "@/lib/hours";
import { arenaClock } from "@/lib/date";
import { ToastProvider } from "@/components/ui";
import { NoiseOverlay } from "./NoiseOverlay";
import { SiteNav } from "./SiteNav";
import { Hero } from "./Hero";
import { Marquee } from "./Marquee";
import { ClubSlideshow } from "./ClubSlideshow";
import { ClubGallery } from "./ClubGallery";
import { imagesIn } from "@/lib/images";
import { RatesSection } from "./RatesSection";
import { CTABand } from "./CTABand";
import { SiteFooter } from "./SiteFooter";
import { BookingSection } from "./booking/BookingSection";
import { EventsSection } from "./events/EventsSection";
import { LiveSection } from "./LiveSection";
import { VisitSection } from "./VisitSection";
import { AuthModal } from "./modals/AuthModal";
import { AccountModal } from "./modals/AccountModal";
import { StaffModal } from "./modals/StaffModal";
import { MembershipSection } from "./MembershipSection";
import { LeaguesPage } from "./leagues/LeaguesPage";
import { WhatsAppButton } from "./WhatsAppButton";
import { AppServiceWorker } from "./InstallApp";
import { isLink } from "@/lib/contact";
import { glideTo, samePageHash } from "@/lib/smoothScroll";
import { BackToTop } from "./BackToTop";
import { TabBar } from "./TabBar";
import { TextsProvider } from "./SiteText";
import type { Config } from "@/types";

/** Re-check the open/closed status once a minute. */
function subscribeToClock(onChange: () => void) {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
}

/**
 * Customer site orchestrator. The `ToastProvider` wraps the body so feature
 * components can raise toasts; the actual page lives in `CustomerContent`.
 */
export function CustomerSurface({
  page = "home",
  initialConfig = null,
}: {
  page?: "home" | "leagues";
  /** The sheet's config built into the page (texts show at once); null = load in the browser. */
  initialConfig?: Config | null;
}) {
  return (
    <ToastProvider>
      <CustomerContent page={page} initialConfig={initialConfig} />
    </ToastProvider>
  );
}

function CustomerContent({ page, initialConfig }: { page: "home" | "leagues"; initialConfig: Config | null }) {
  const { data: configData } = useConfig(initialConfig);
  const { data: sessionData } = useSession();
  const config = configData ?? DEFAULT_CONFIG;
  // Placeholders until the sheet answers (the defaults would flash wrong prices / no photos).
  const loading = !configData;
  const session = sessionData ?? null;

  // Modal state: the auth modal (with its initial tab) and the account modal.
  const [authTab, setAuthTab] = useState<"login" | "register" | "forgot">("login");
  const [authOpen, setAuthOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [staffOpen, setStaffOpen] = useState(false);
  const { data: staffView = false } = useStaffAuth();
  const staffLogout = useStaffLogout();

  const openAuth = useCallback((tab: "login" | "register" | "forgot" = "login") => {
    setAuthTab(tab);
    setAuthOpen(true);
  }, []);
  const openAccount = useCallback(() => setAccountOpen(true), []);

  // Live open/closed state from the real clock. `useSyncExternalStore` keeps the
  // server render (default open) and client hydration in sync, then refreshes
  // each minute — the design treated this as a manual `openNow` prop.
  const getOpenNow = useCallback(() => isOpenAt(config, arenaClock()), [config]); // arena time, not the device's
  const openNow = useSyncExternalStore(subscribeToClock, getOpenNow, () => true);

  // Section links glide instead of jumping (client, 2026-12-28). Runs before
  // Next.js's own link handling (capture phase), which would jump; the phone
  // menu's links close the menu first and glide themselves (SiteNav).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!a || a.closest("[data-testid=site-menu-layer]")) return;
      const id = samePageHash(a.getAttribute("href") ?? "", window.location.pathname);
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      e.preventDefault();
      glideTo(target);
      history.replaceState(null, "", `#${id}`);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return (
    <TextsProvider texts={loading ? undefined : config.texts}>
      <NoiseOverlay />
      <SiteNav
        openNow={openNow}
        session={session}
        onAccount={openAccount}
        onLogin={() => openAuth("login")}
      />
      {page === "leagues" ? (
        <main>
          <LeaguesPage />
        </main>
      ) : (
      <main>
        <Hero config={config} openNow={openNow} loading={loading} />
        <Marquee />
        <ClubSlideshow images={imagesIn(config.images, "slideshow")} seconds={config.slideshowSeconds} loading={loading} />
        <RatesSection config={config} loading={loading} />
        <LiveSection config={config} loading={loading} />
        <BookingSection
          config={config}
          session={session}
          onViewBookings={openAccount}
          onRequestLogin={() => openAuth("login")}
          loading={loading}
        />
        <EventsSection
          loading={loading}
          config={config}
          session={session}
          onRequestLogin={() => openAuth("login")}
        />
        <MembershipSection plans={config.plans} />
        <ClubGallery images={imagesIn(config.images, "club")} loading={loading} />
        <CTABand />
        <VisitSection config={config} />
      </main>
      )}
      <AppServiceWorker />
      <BackToTop />
      <TabBar
        page={page}
        loggedIn={!!session}
        meOpen={accountOpen || authOpen}
        onMe={() => (session ? openAccount() : openAuth("login"))}
      />
      {isLink(config.social.wa) && <WhatsAppButton href={config.social.wa.trim()} />}
      <SiteFooter
        config={config}
        openNow={openNow}
        staffView={staffView}
        onStaff={() => (staffView ? staffLogout.mutate() : setStaffOpen(true))}
      />
      <StaffModal open={staffOpen} onClose={() => setStaffOpen(false)} />

      <AuthModal open={authOpen} initialTab={authTab} onClose={() => setAuthOpen(false)} />
      <AccountModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        session={session}
        events={config.events}
        tableList={config.tableList}
        sessions={config.pricing.sessions}
        cancelCutoff={config.cancelCutoff}
        onForgotPassword={() => {
          setAccountOpen(false);
          openAuth("forgot");
        }}
      />
    </TextsProvider>
  );
}
