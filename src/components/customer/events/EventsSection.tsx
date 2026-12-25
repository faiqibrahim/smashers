"use client";

import { useMemo, useState } from "react";
import type { Config, Session } from "@/types";
import { useRegistrations } from "@/lib/hooks";
import { useArenaClock } from "@/lib/hooks/useArenaClock";
import { useToast } from "@/components/ui";
import { buildEventsView } from "@/lib/events";
import { RegisterModal } from "../modals/RegisterModal";
import { EventCard } from "./EventCard";

/**
 * `#events` — the live events catalog. Reads registrations for capacity/state;
 * "Register" opens the by-day register modal (linking by `event.id`). A
 * logged-out attempt routes to the auth modal, then continues after login.
 */
export function EventsSection({
  config,
  session,
  onRequestLogin,
}: {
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
      className="relative z-[2] scroll-mt-24 border-t border-white/[0.06] bg-[#0d0d10] px-5 py-[72px] sm:px-10 sm:py-[100px]"
    >
      <div className="mx-auto max-w-[1280px]">
        <div className="mb-8 flex flex-col gap-5 sm:mb-[50px] sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
              05 / What&apos;s on
            </div>
            <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
              Leagues &amp;
              <br />
              training.
            </h2>
          </div>
          <a
            href="/leagues"
            data-testid="events-rankings-link"
            className="self-start rounded-[10px] border border-white/[0.16] bg-white/[0.04] px-5 py-3 text-sm font-semibold text-[var(--text)] no-underline transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)] sm:self-auto"
          >
            Rankings &amp; results →
          </a>
        </div>

        {/* Compact cards: one column on phones, two side by side from tablets,
            three on wide screens when there are three or more. */}
        <div
          data-testid="events-list"
          className={`grid grid-cols-1 gap-3 sm:gap-4 min-[700px]:grid-cols-2 ${
            cards.length >= 3 ? "min-[1180px]:grid-cols-3" : "max-w-[960px]"
          }`}
        >
          {cards.map((vm) => (
            <EventCard key={vm.id} vm={vm} onRegister={() => register(vm.id)} />
          ))}
        </div>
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
