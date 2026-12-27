"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import type { LeagueStanding, LeagueSummary, RankedPlayer } from "@/types";
import { useLeagues } from "@/lib/hooks";
import { initials } from "@/lib/leagues";
import { fromISODate } from "@/lib/date";
import { SectionTitle } from "../SectionTitle";
import { ViewablePhoto } from "../PhotoViewer";

/**
 * `/leagues` — the Ranking League page (client, 2026-12-25): the Top 5 players
 * by points added up across every league (with their profile photos), the full
 * overall ranking, and every previous league — pick one to see its complete
 * standings. All of it comes from the sheet (Leagues + League Results tabs);
 * staff never edit the site.
 */
export function LeaguesPage() {
  const { data, isPending, isError, refetch } = useLeagues();
  const [picked, setPicked] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const leagues = data?.leagues ?? [];
  const ranking = data?.ranking ?? [];
  const current = leagues.find((l) => l.id === picked) ?? leagues[0] ?? null;

  const open = (id: string) => {
    setPicked(id);
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="relative z-[2]">
      <section className="mx-auto max-w-[1280px] px-5 pb-[70px] pt-[130px] sm:px-10 sm:pt-[150px]">
        <SectionTitle
          as="h1"
          size="page"
          label="Ranking League"
          sub="Every league's ranking points, added up. Play more leagues, finish higher, climb the table."
        >
          <em>Rankings</em>
        </SectionTitle>

        {isPending ? (
          <Note>Loading the rankings…</Note>
        ) : isError ? (
          <Note>
            Couldn&apos;t load the rankings.{" "}
            <button type="button" className="font-semibold text-[var(--orange-2)] underline" onClick={() => void refetch()}>
              Try again
            </button>
          </Note>
        ) : ranking.length === 0 ? (
          <Note>
            Results appear here after the first league. See you at the table!
            <Link href="/#events" className="mx-auto mt-4 block w-fit rounded-xl bg-[var(--orange)] px-5 py-3 text-[14px] font-bold text-[#0a0a0c] no-underline">
              See upcoming leagues →
            </Link>
          </Note>
        ) : (
          <TopFive players={ranking.slice(0, 5)} />
        )}
      </section>

      {ranking.length > 0 && (
        <section className="border-t border-white/[0.06] bg-[#0d0d10] px-5 py-[80px] sm:px-10">
          <div className="mx-auto grid max-w-[1280px] gap-12 min-[1000px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div>
              <SectionHead index="01" eyebrow="All players" title="Overall ranking" />
              <OverallTable players={ranking} />
            </div>
            <div>
              <SectionHead index="02" eyebrow="Previous leagues" title="League results" />
              <LongList count={leagues.length} phoneLimit={5} noun="leagues" testId="league-list" boxClass="sm:max-h-[560px]">
                {(hidden) => (
                  <div className="flex flex-col gap-2.5 sm:pr-1">
                    {leagues.map((l, i) => (
                      <div key={l.id} className={hidden(i) ? "max-sm:hidden" : ""}>
                        <LeagueCard league={l} active={current?.id === l.id} onOpen={() => open(l.id)} />
                      </div>
                    ))}
                  </div>
                )}
              </LongList>
            </div>
          </div>

          {current && (
            <div ref={resultsRef} className="mx-auto mt-16 max-w-[1280px] scroll-mt-24" data-testid="league-standings">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
                    {[dateLabel(current.dateISO), current.note].filter(Boolean).join(" · ") || "League results"}
                  </div>
                  <h3 className="font-display text-[clamp(26px,4vw,42px)] uppercase leading-none" data-testid="league-standings-title">
                    {current.name}
                  </h3>
                </div>
                <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#9d9da6]">{current.players} players</div>
              </div>
              <StandingsTable rows={current.standings} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <div className="mt-10 rounded-2xl border border-dashed border-white/10 p-8 text-center text-[14px] text-[#9d9da6]">{children}</div>
  );
}

function SectionHead({ index, eyebrow, title }: { index: string; eyebrow: string; title: string }) {
  return (
    <div className="mb-6" data-index={index}>
      <SectionTitle label={eyebrow}>{title}</SectionTitle>
    </div>
  );
}

/** Top 5 by total points: big portrait cards; #1 leads (full width on phones). */
function TopFive({ players }: { players: RankedPlayer[] }) {
  return (
    <div className="mt-12" data-testid="top-five">
      <div className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-[#9d9da6]">Top 5 · all leagues</div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 min-[1000px]:grid-cols-5">
        {players.map((p, i) => (
          <div
            key={`${p.rank}-${p.name}`}
            data-testid={`top-${i + 1}`}
            className={`group relative overflow-hidden rounded-2xl border bg-[#141418] transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_18px_44px_rgba(0,0,0,.45)] ${
              i === 0
                ? "col-span-2 border-[rgba(255,94,26,0.55)] shadow-[0_20px_60px_rgba(255,94,26,0.18)] sm:col-span-1"
                : "border-white/[0.08]"
            }`}
          >
            <div className={`relative w-full overflow-hidden ${i === 0 ? "aspect-[4/3] sm:aspect-[4/5]" : "aspect-[4/5]"}`}>
              <Portrait photo={p.photo} name={p.name} />
              <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_30%,rgba(10,10,12,0.55)_55%,rgba(10,10,12,0.95))]" />
              <div
                className={`absolute left-3 top-3 flex h-[42px] min-w-[42px] items-center justify-center rounded-xl px-2 font-display text-[22px] ${
                  i === 0 ? "bg-[var(--orange)] text-[#0a0a0c]" : "bg-[rgba(10,10,12,0.78)] text-white backdrop-blur-[6px]"
                }`}
              >
                {p.rank}
              </div>
              <div className="absolute inset-x-0 bottom-0 p-3.5">
                <div className="text-[16px] font-bold leading-tight sm:text-[17px]">{p.name}</div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-display text-[26px] leading-none text-[var(--orange-2)]">{p.points}</span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#c8c8cf]">pts</span>
                </div>
                <div className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#9d9da6]">
                  {p.leagues} {p.leagues === 1 ? "league" : "leagues"}
                </div>
              </div>
              {/* Tap the card to see the photo big. */}
              {p.photo && (
                <ViewablePhoto src={p.photo} name={p.name} className="absolute inset-0 z-[3]">
                  <span className="sr-only">View photo</span>
                </ViewablePhoto>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function OverallTable({ players }: { players: RankedPlayer[] }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const list = needle ? players.filter((p) => p.name.toLowerCase().includes(needle)) : players;
  return (
    <div data-testid="overall-ranking">
      {players.length > 10 && (
        <label className="mb-3 flex items-center gap-2.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3.5 focus-within:border-[var(--orange)]">
          <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9d9da6" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Find a player (${players.length})`}
            aria-label="Find a player"
            data-testid="ranking-search"
            className="min-h-[46px] w-full bg-transparent text-[15px] text-[var(--text)] outline-none placeholder:text-[#6b6b74]"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Clear" className="text-[18px] leading-none text-[#9d9da6]">
              ×
            </button>
          )}
        </label>
      )}
      <LongList count={list.length} phoneLimit={needle ? list.length : 10} noun="players" boxClass="sm:max-h-[560px]" framed>
        {(hidden) => (
          <>
            <TableHead cols="grid-cols-[40px_1fr_auto_56px] sm:grid-cols-[44px_1fr_auto_64px]" labels={["#", "Player", "Leagues", "Points"]} />
            {list.length === 0 && <div className="px-4 py-6 text-center text-[13.5px] text-[#9d9da6]">No player called “{q.trim()}”.</div>}
            {list.map((p, i) => (
              <div
                key={`${p.rank}-${p.name}`}
                className={`grid grid-cols-[40px_1fr_auto_56px] items-center gap-3 border-b border-white/[0.05] px-4 py-2.5 last:border-b-0 sm:grid-cols-[44px_1fr_auto_64px] ${hidden(i) ? "max-sm:hidden" : ""}`}
              >
                <span className={`font-display text-[19px] ${p.rank <= 5 ? "text-[var(--orange-2)]" : "text-[#9d9da6]"}`}>{p.rank}</span>
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar photo={p.photo} name={p.name} />
                  <span className="line-clamp-2 text-[14px] font-semibold leading-snug sm:truncate">{p.name}</span>
                </span>
                <span className="text-right font-mono text-[12px] text-[#9d9da6]">{p.leagues}</span>
                <span className="text-right font-display text-[19px]">{p.points}</span>
              </div>
            ))}
          </>
        )}
      </LongList>
    </div>
  );
}

/** Column titles; they stay at the top while a computer's list box scrolls. */
function TableHead({ cols, labels }: { cols: string; labels: string[] }) {
  return (
    <div className={`sticky top-0 z-[1] grid ${cols} items-center gap-3 border-b border-white/[0.08] bg-[#17171b] px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6b6b74]`}>
      {labels.map((l, i) => (
        <span key={l} className={i >= 2 || (labels.length === 3 && i === 2) ? "text-right" : ""}>
          {l}
        </span>
      ))}
    </div>
  );
}

/**
 * A list that can grow long (players, leagues): on phones the first
 * `phoneLimit` rows + "Show all N" (no scroll box inside the page — fingers get
 * stuck in those); on bigger screens all rows in a box that scrolls by itself.
 */
function LongList({
  count,
  phoneLimit,
  noun,
  boxClass,
  framed,
  testId,
  children,
}: {
  count: number;
  phoneLimit: number;
  noun: string;
  boxClass: string;
  framed?: boolean;
  testId?: string;
  children: (hidden: (i: number) => boolean) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const hidden = (i: number) => !all && i >= phoneLimit;
  return (
    <div>
      <div
        data-testid={testId}
        className={`${framed ? "rounded-2xl border border-white/[0.08] bg-[#111115]" : ""} sm:overflow-y-auto sm:overscroll-contain ${boxClass} [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent]`}
      >
        {children(hidden)}
      </div>
      {count > phoneLimit && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          data-testid={testId ? `${testId}-more` : undefined}
          className="mt-3 w-full rounded-xl border border-white/[0.16] bg-white/[0.04] p-3 text-[14px] font-semibold text-[var(--text)] sm:hidden"
        >
          {all ? "Show fewer" : `Show all ${count} ${noun}`}
        </button>
      )}
    </div>
  );
}

function LeagueCard({ league, active, onOpen }: { league: LeagueSummary; active: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid={`league-${league.id}`}
      aria-pressed={active}
      className={`flex w-full items-center justify-between gap-4 rounded-xl border px-4 py-3.5 text-left transition-colors ${
        active
          ? "border-[var(--orange)] bg-[rgba(255,94,26,0.1)]"
          : "border-white/[0.08] bg-white/[0.03] hover:border-white/25"
      }`}
    >
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-snug">{league.name}</span>
        <span className="mt-0.5 block text-[12.5px] text-[#9d9da6]">
          {[dateLabel(league.dateISO), `${league.players} players`].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="shrink-0 text-right">
        {league.winner && (
          <>
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#6b6b74]">Winner</span>
            <span className="block text-[13px] font-semibold text-[var(--acid)]">{league.winner}</span>
          </>
        )}
      </span>
    </button>
  );
}

function StandingsTable({ rows }: { rows: LeagueStanding[] }) {
  return (
    <LongList count={rows.length} phoneLimit={10} noun="players" boxClass="sm:max-h-[600px]" framed>
      {(hidden) => (
        <>
          <TableHead cols="grid-cols-[40px_1fr_56px] sm:grid-cols-[64px_1fr_72px]" labels={["Pos", "Player", "Points"]} />
          {rows.map((r, i) => (
            <div
              key={`${i}-${r.name}`}
              data-testid={`standing-${i}`}
              className={`grid grid-cols-[40px_1fr_56px] items-center gap-3 border-b border-white/[0.05] px-4 py-2.5 last:border-b-0 sm:grid-cols-[64px_1fr_72px] ${hidden(i) ? "max-sm:hidden" : ""}`}
            >
              <span className={`font-display text-[19px] ${r.position === 1 ? "text-[var(--orange-2)]" : "text-[#c8c8cf]"}`}>
                {r.position || "–"}
              </span>
              <span className="flex min-w-0 items-center gap-3">
                <Avatar photo={r.photo} name={r.name} />
                <span className="line-clamp-2 text-[14px] font-semibold leading-snug sm:truncate">{r.name}</span>
              </span>
              <span className="text-right font-display text-[19px]">{r.points}</span>
            </div>
          ))}
        </>
      )}
    </LongList>
  );
}

/** Round photo (or initials) next to a name. */
function Avatar({ photo, name }: { photo?: string; name: string }) {
  return (
    <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-white/10 bg-[#1d1d23]">
      {photo ? (
        <ViewablePhoto src={photo} name={name} className="block h-full w-full">
          {/* eslint-disable-next-line @next/next/no-img-element -- our own /api/photos route (or a demo data URL) */}
          <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" />
        </ViewablePhoto>
      ) : (
        <span className="flex h-full w-full items-center justify-center font-mono text-[11px] text-[#9d9da6]">{initials(name)}</span>
      )}
    </span>
  );
}

/** A Top 5 portrait: the player's photo, or big initials on a warm gradient. */
function Portrait({ photo, name }: { photo?: string; name: string }) {
  if (photo) {
    // eslint-disable-next-line @next/next/no-img-element -- our own /api/photos route (or a demo data URL)
    return <img src={photo} alt={name} className="absolute inset-0 h-full w-full object-cover" />;
  }
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_30%_20%,rgba(255,94,26,0.35),transparent_60%),linear-gradient(160deg,#1f1f26,#0e0e11)]">
      <span className="font-display text-[clamp(40px,7vw,64px)] text-white/25">{initials(name)}</span>
    </div>
  );
}

/** "Sun 13 Dec 2026" ("" when unknown). */
function dateLabel(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  return fromISODate(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}
