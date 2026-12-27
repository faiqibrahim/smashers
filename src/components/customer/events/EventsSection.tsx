"use client";

import { useMemo, useState } from "react";
import type { Config, Session } from "@/types";
import { useRegistrations } from "@/lib/hooks";
import { useArenaClock } from "@/lib/hooks/useArenaClock";
import { useToast } from "@/components/ui";
import { buildEventsView } from "@/lib/events";
import { RegisterModal } from "../modals/RegisterModal";
import { EventCard } from "./EventCard";
import { SectionTitle } from "../SectionTitle";
import { Skeleton } from "../Skeleton";
import { SwipeRow } from "../SwipeRow";

/**
 * `#events` — the live events catalog. Reads registrations for capacity/state;
 * "Register" opens the by-day register modal (linking by `event.id`). A
 * logged-out attempt routes to the auth modal, then continues after login.
 */
export function EventsSection({
  loading = false,
  config,
  session,
  onRequestLogin,
}: {
  /** The sheet is still loading: placeholder cards. */
  loading?: boolean;
  /** Events + the bank-transfer details for paid registrations. */
  config: Config;
  session: Session | null;
  onRequestLogin: () => void;
}) {
  const events = config.events;
  const { toast } = useToast();
  const { data: regsData } = useRegistrations();
  const registrations = useMemo(() => regsData ?? [], [regsData]);
  const clock = useArenaClock();
  const today = clock?.dateISO ?? null;
  const nowMin = clock?.minutes;
  const [openId, setOpenId] = useState<string | null>(null);
  // Logged out: log in first, then reopen this event's register modal.
  const [resumeId, setResumeId] = useState<string | null>(null);
  if (resumeId && session) {
    setResumeId(null);
    setOpenId(resumeId);
  }

  const cards = useMemo(
    () => buildEventsView({ events, registrations, session, today, nowMin }),
    [events, registrations, session, today, nowMin],
  );

  const register = (eventId: string) => {
    if (!session) {
      setResumeId(eventId);
      onRequestLogin();
      toast("Log in to register for events", "warn");
      return;
    }
    setOpenId(eventId);
  };

  return (
    <section
      id="events"
      className="relative z-[2] scroll-mt-24 border-t border-white/[0.06] bg-[#0d0d10] px-5 py-[48px] sm:px-10 sm:py-[100px]"
    >
      <div className="mx-auto max-w-[1280px]">
        <div className="mb-6 flex flex-col gap-5 sm:mb-[50px] sm:flex-row sm:items-end sm:justify-between">
          <SectionTitle label="What's on" sub="Weekend Ranking League and Group Training — register by the day.">
            Leagues &amp; <em>training</em>
          </SectionTitle>
          <a
            href="/leagues"
            data-testid="events-rankings-link"
            className="self-start max-sm:hidden rounded-xl border border-white/[0.16] bg-white/[0.04] px-5 py-3 text-sm font-semibold text-[var(--text)] no-underline transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)] sm:self-auto"
          >
            Rankings &amp; results →
          </a>
        </div>

        {/* Compact cards: one column on phones, two side by side from tablets,
            three on wide screens when there are three or more. */}
        <SwipeRow
          testId="events-list"
          className={`-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-[700px]:mx-0 min-[700px]:grid min-[700px]:grid-cols-2 min-[700px]:gap-4 min-[700px]:overflow-visible min-[700px]:px-0 min-[700px]:pb-0 ${
            cards.length >= 3 ? "min-[1180px]:grid-cols-3" : "min-[700px]:max-w-[960px]"
          }`}
        >
          {loading && [0, 1].map((i) => <Skeleton key={i} className="h-[170px] w-[88%] shrink-0 rounded-2xl min-[700px]:w-auto" />)}
          {!loading && cards.map((vm) => (
            <div key={vm.id} className={`shrink-0 snap-start max-[699px]:scroll-ml-5 min-[700px]:w-auto ${cards.length > 1 ? "w-[88%]" : "w-full"}`}>
              <EventCard vm={vm} onRegister={() => register(vm.id)} />
            </div>
          ))}
        </SwipeRow>
        <a
          href="/leagues"
          className="mt-5 flex min-h-[48px] items-center justify-center rounded-xl border border-white/[0.16] bg-white/[0.04] text-[14.5px] font-semibold text-[var(--text)] no-underline sm:hidden"
        >
          Rankings &amp; results →
        </a>
      </div>
      <RegisterModal
        open={!!openId}
        onClose={() => setOpenId(null)}
        event={events.find((e) => e.id === openId) ?? null}
        session={session}
        registrations={registrations}
        today={today}
        nowMin={nowMin}
        config={config}
      />
    </section>
  );
}
