"use client";

import { useMemo } from "react";
import type { ArenaEvent, Session } from "@/types";
import { useRegistrations, useCreateRegistration } from "@/lib/hooks";
import { useToast } from "@/components/ui";
import { buildEventsView } from "@/lib/events";
import { EventCard } from "./EventCard";

/**
 * `#events` — the live events catalog. Reads registrations for capacity/state
 * and registers the logged-in user via `useCreateRegistration` (linking by
 * `event.id`). A logged-out register attempt routes to the auth modal.
 */
export function EventsSection({
  events,
  session,
  onRequestLogin,
}: {
  events: ArenaEvent[];
  session: Session | null;
  onRequestLogin: () => void;
}) {
  const { toast } = useToast();
  const { data: regsData } = useRegistrations();
  const registrations = useMemo(() => regsData ?? [], [regsData]);
  const createReg = useCreateRegistration();

  const cards = useMemo(
    () => buildEventsView({ events, registrations, session }),
    [events, registrations, session],
  );

  const register = (eventId: string, title: string) => {
    if (!session) {
      onRequestLogin();
      toast("Log in to register for events", "warn");
      return;
    }
    // Guard against a double-register if state is momentarily stale.
    const already = registrations.some(
      (r) => r.phone === session.phone && r.eventName === eventId && r.status !== "cancelled",
    );
    // A second click before the first mutation settles would also pass the
    // `already` check (cache not refreshed yet), so drop it while pending.
    if (already || createReg.isPending) return;
    createReg.mutate(
      { phone: session.phone, name: `${session.firstName} ${session.lastName}`, eventName: eventId },
      {
        onSuccess: () => toast(`Registered for ${title}!`, "success"),
        onError: (e) => toast(e.message, "error"),
      },
    );
  };

  return (
    <section
      id="events"
      className="relative z-[2] scroll-mt-24 border-t border-white/[0.06] bg-[#0d0d10] px-5 py-[100px] sm:px-10"
    >
      <div className="mx-auto max-w-[1280px]">
        <div className="mb-[50px] flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="mb-3.5 font-mono text-xs uppercase tracking-[0.2em] text-[var(--orange)]">
              03 / What&apos;s on
            </div>
            <h2 className="font-display text-[clamp(34px,5vw,64px)] uppercase leading-[0.96] tracking-[-0.01em]">
              Tournaments,
              <br />
              leagues &amp; nights out.
            </h2>
          </div>
          <a
            href="#booking"
            className="border-b border-[rgba(198,255,0,0.4)] pb-[3px] font-mono text-xs tracking-[0.14em] text-[var(--acid)] no-underline"
          >
            View full calendar →
          </a>
        </div>

        <div className="grid grid-cols-1 gap-[18px] min-[560px]:grid-cols-2 min-[920px]:grid-cols-4">
          {cards.map((vm) => (
            <EventCard key={vm.id} vm={vm} onRegister={() => register(vm.id, vm.title)} />
          ))}
        </div>
      </div>
    </section>
  );
}
