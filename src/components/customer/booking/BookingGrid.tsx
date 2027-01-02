"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BookingView, CellState, GridBar, GridCell, TableHead } from "@/lib/grid";

/** Closed tables (Maintenance tab): hatched, so they read differently from bookings. */
const CLOSED_BG = "repeating-linear-gradient(45deg,#3a3a42 0 5px,#25252b 5px 10px)";
/** Other people's bookings. */
const BOOKED = "#7c5cff";
/** The viewer's own bookings. */
const MINE = "#1fbf75";
/** Unpaid holds / payments pending approval (may free up). */
const HOLD = "#f5a524";

/**
 * Row height of one 30-minute slot — bars are positioned by the minute. A CSS
 * variable: 44 px on phones (bigger to tap, client 2026-12-28), 40 px from `sm:`.
 */
const ROW_PX = 40;
const ROW_VAR = "[--row:44px] sm:[--row:40px]";
/** `n` minutes as a CSS length in rows. */
const rows = (min: number) => `calc(var(--row) * ${min / 30})`;
/** The current row height (px) of a grid element. */
const rowPx = (el: HTMLElement) => parseFloat(getComputedStyle(el).getPropertyValue("--row")) || ROW_PX;

const LEGEND: { label: string; swatch: string; kind?: string }[] = [
  { label: "Free", swatch: "rgba(255,255,255,.12)" },
  { label: "Your pick", swatch: "#ff5e1a" },
  { label: "Booked", swatch: BOOKED, kind: "booked" },
  { label: "On hold", swatch: HOLD, kind: "hold" },
  { label: "Yours", swatch: MINE, kind: "mine" },
  { label: "Event", swatch: "#2f86d8", kind: "event" },
  { label: "Closed", swatch: CLOSED_BG, kind: "closed" },
];

/** Background for a grid cell by state. Taken cells stay dark: a bar draws over them. */
function cellBg(state: CellState): string {
  switch (state) {
    case "event":
    case "maintenance":
    case "booked":
      return "rgba(255,255,255,.01)";
    case "picked":
      return "var(--orange)";
    case "in-slot":
      return "rgba(255,94,26,.14)";
    default:
      return "rgba(255,255,255,.025)";
  }
}

/**
 * The interactive grid: rows = 30-min slots, columns = tables. Tap an open cell
 * to set the start + pick that table; tap a table header to add/remove it.
 */
export function BookingGrid({
  view,
  tablesN,
  onPickCell,
  onToggleTable,
  staffView = false,
  focusSlot,
  scrollKey,
  loading = false,
  nowMin = null,
}: {
  /** Today: minutes since the grid's first row right now — draws the "now" line (null = none). */
  nowMin?: number | null;
  /** Bookings not loaded yet: cover the grid (taken slots must never look free). */
  loading?: boolean;
  view: BookingView;
  tablesN: number;
  onPickCell: (table: number, slot: number) => void;
  onToggleTable: (table: number) => void;
  /** Staff unlocked: every booking shows the customer's name. */
  staffView?: boolean;
  /** Row to bring into view (the current time today, else the chosen start). */
  focusSlot: number;
  /** Scroll to `focusSlot` whenever this changes (the day, or "now" once known). */
  scrollKey: string;
}) {
  const gridCols = `58px repeat(${tablesN},minmax(50px,1fr))`;
  // Open the grid at the current time (today) or at the chosen start, so the
  // free slots ahead are in view; earlier slots stay reachable by scrolling up.
  const scroller = useRef<HTMLDivElement>(null);
  const scrolledFor = useRef<string | null>(null);
  // Phones: a ~3-hour window around now / the chosen start; "Show all times" opens the whole day (no inner scroll).
  const [allTimes, setAllTimes] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el || view.closed || scrolledFor.current === scrollKey) return;
    scrolledFor.current = scrollKey;
    // One row of context above, so the current slot isn't hidden under the header.
    el.scrollTo({ top: Math.max(0, (focusSlot - 1) * rowPx(el)), behavior: "auto" });
  }, [scrollKey, focusSlot, view.closed]);
  // Few tables fit any screen; many tables scroll sideways.
  const minWidth = tablesN > 4 ? 560 : undefined;
  // The key lists only colours on this day's grid (Free + Your pick always).
  const kinds = new Set<string>(view.bars.map((b) => (b.kind === "booking" ? (b.pending ? "hold" : "booked") : b.kind)));
  const legend = LEGEND.filter((l) => !l.kind || kinds.has(l.kind));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 sm:gap-2.5">
        <div className="text-[13.5px] font-semibold text-[var(--text)] sm:text-[14px]">
          {staffView ? (
            "Staff view · names visible"
          ) : (
            <>
              Tap a free time to pick it<span className="font-normal text-[#9d9da6] max-sm:hidden"> · tap a table name to add it</span>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-x-2.5 gap-y-1 font-mono text-[9.5px] tracking-[0.02em] text-[#a8a8b0] sm:gap-x-3 sm:gap-y-1.5 sm:text-[10.5px] sm:tracking-[0.04em]">
          {legend.map((l) => (
            <span key={l.label} className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 shrink-0 rounded-[2px] sm:h-[9px] sm:w-[9px] sm:rounded-[3px]" style={{ background: l.swatch }} />
              {l.label}
            </span>
          ))}
        </div>
      </div>

      <div className="relative">
      {loading && (
        <div data-testid="grid-loading" className="absolute inset-0 z-[6] flex items-center justify-center rounded-[14px] bg-[rgba(13,13,17,0.82)]">
          <span className="flex items-center gap-2.5 rounded-full border border-white/10 bg-[#141418] px-4 py-2.5 text-[14px] font-semibold text-[#c8c8cf]">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-[var(--orange)] motion-reduce:animate-none" />
            Loading free times…
          </span>
        </div>
      )}
      <div
        ref={scroller}
        data-testid="booking-grid-scroll"
        className={`${ROW_VAR} overflow-auto rounded-[14px] border border-white/[0.08] bg-[#0d0d11] sm:max-h-[480px] ${
          allTimes ? (minWidth ? "max-sm:overflow-y-visible" : "max-sm:overflow-visible") : "max-h-[310px]"
        }`}
      >
        <div style={{ minWidth }}>
          {/* Header: TIME + table toggles */}
          <div
            className={`sticky top-0 z-[4] grid bg-[#0d0d11] shadow-[0_6px_14px_rgba(0,0,0,0.45)] ${allTimes && !minWidth ? "max-sm:top-[65px] max-sm:min-[400px]:top-[69px]" : ""}`}
            style={{ gridTemplateColumns: gridCols }}
          >
            <div className="sticky left-0 z-[5] flex min-h-[44px] items-center justify-center border-b border-r border-white/[0.08] bg-[#0d0d11] font-mono text-[9px] tracking-[0.1em] text-[#85858d]">
              TIME
            </div>
            {view.tableHeads.map((th) => (
              <TableHeadButton key={th.table} head={th} onToggle={onToggleTable} />
            ))}
          </div>

          {/* Slot rows, with bookings / events / closures drawn over them as bars */}
          <div className="relative">
            {view.rows.map((row) => (
              <div key={row.slot} className="grid" style={{ gridTemplateColumns: gridCols }}>
                <div
                  className="sticky left-0 z-[2] flex h-[var(--row)] items-center justify-end border-b border-r border-white/[0.05] bg-[#0d0d11] pr-2.5 font-mono text-[10px]"
                  style={{ color: row.onHour ? "#c8c8cf" : "#85858d" }}
                >
                  {row.axisLabel}
                </div>
                {row.cells.map((cell) => (
                  <Cell key={cell.table} cell={cell} onPick={onPickCell} />
                ))}
              </div>
            ))}
            <div
              className="pointer-events-none absolute inset-0 z-[1] grid"
              style={{ gridTemplateColumns: gridCols }}
            >
              <div />
              {Array.from({ length: tablesN }, (_, i) => (
                <div key={i} className="relative">
                  {view.bars
                    .filter((b) => b.table === i + 1)
                    .map((b) => (
                      <Bar key={b.key} bar={b} />
                    ))}
                </div>
              ))}
            </div>
            {nowMin != null && nowMin >= 0 && nowMin < view.rows.length * 30 && (
              <div
                aria-hidden
                data-testid="grid-now"
                className="pointer-events-none absolute inset-x-0 z-[3] h-0"
                style={{ top: rows(nowMin) }}
              >
                <div className="absolute left-[58px] right-0 top-0 h-[2px] -translate-y-1/2 bg-[#ff3b30] shadow-[0_0_8px_rgba(255,59,48,0.7)]" />
                <div className="absolute left-[52px] top-0 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-[#ff3b30] shadow-[0_0_8px_rgba(255,59,48,0.8)]" />
                <div className="absolute left-1 top-0 -translate-y-1/2 rounded-[5px] bg-[#ff3b30] px-1.5 py-[1px] font-mono text-[9px] font-bold tracking-[0.06em] text-white">
                  NOW
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      </div>
      <div className="mt-2 text-center font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#85858d] max-sm:hidden">
        Scroll the grid for more times ↕
      </div>
      <button
        type="button"
        data-testid="grid-all-times"
        aria-expanded={allTimes}
        onClick={() => {
          const next = !allTimes;
          setAllTimes(next);
          // Back to the short window: bring "now" / the chosen start into view again.
          if (!next)
            requestAnimationFrame(() => {
              const el = scroller.current;
              el?.scrollTo({ top: Math.max(0, (focusSlot - 1) * rowPx(el)) });
            });
        }}
        className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.03] text-[13.5px] font-semibold text-[#c8c8cf] sm:hidden"
      >
        {allTimes ? "Show fewer times ↑" : "Show all times ↓"}
      </button>
    </>
  );
}

function TableHeadButton({
  head,
  onToggle,
}: {
  head: TableHead;
  onToggle: (table: number) => void;
}) {
  const bg = head.selected
    ? "var(--orange)"
    : head.available
      ? "rgba(255,255,255,.05)"
      : "rgba(255,255,255,.015)";
  const color = head.selected ? "#0a0a0c" : head.available ? "var(--text)" : "#55555c";
  return (
    <button
      type="button"
      title={head.size ? `${head.label} · court ${head.size} · tap to add or remove` : "Add or remove this table"}
      data-testid={`thead-${head.table}`}
      disabled={!head.available}
      onClick={() => onToggle(head.table)}
      className="flex min-h-[44px] flex-col items-center justify-center border-b border-l border-white/[0.05] border-b-white/10 px-1 py-1.5 text-center font-display text-[13px] leading-tight transition-[background] disabled:cursor-not-allowed"
      style={{ background: bg, color, cursor: head.available ? "pointer" : "not-allowed" }}
    >
      <span>{head.label}</span>
      {head.size && (
        <span className="mt-0.5 font-mono text-[9px] font-normal tracking-[0.02em] opacity-90">{head.size}</span>
      )}
    </button>
  );
}

function Cell({ cell, onPick }: { cell: GridCell; onPick: (table: number, slot: number) => void }) {
  return (
    <div
      title={cell.title}
      data-testid={`cell-${cell.table}-${cell.slot}`}
      data-state={cell.state}
      onClick={cell.selectable ? () => onPick(cell.table, cell.slot) : undefined}
      className="h-[var(--row)] border-b border-r border-white/[0.04] transition-[filter] hover:brightness-125"
      style={{ background: cellBg(cell.state), cursor: cell.selectable ? "pointer" : "default" }}
    />
  );
}

function barStyle(bar: GridBar): { background: string; edge: string; text: string } {
  switch (bar.kind) {
    case "mine":
      return { background: MINE + "e6", edge: "#7dffc0", text: "#04140c" };
    case "event":
      return { background: (bar.color ?? "#2f86d8") + "d9", edge: "#ffffffaa", text: "#ffffff" };
    case "closed":
      return { background: CLOSED_BG, edge: "#8a8a93", text: "#d6d6dc" };
    default:
      return bar.pending
        ? { background: `repeating-linear-gradient(135deg,${HOLD}d9 0 6px,${HOLD}b0 6px 12px)`, edge: "#ffe2a8", text: "#1a1203" }
        : { background: BOOKED + "e0", edge: "#c4b5ff", text: "#ffffff" };
  }
}

/** Re-render every second while a hold countdown is visible. */
function subscribeSecond(cb: () => void) {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
}
const nowSec = () => Math.floor(Date.now() / 1000);
const serverSec = () => 0;

/** "08:42" until an unpaid hold lapses. */
function HoldCountdown({ expiresAt }: { expiresAt: string }) {
  const now = useSyncExternalStore(subscribeSecond, nowSec, serverSec);
  if (!now) return null;
  const left = Math.max(0, Math.floor(Date.parse(expiresAt) / 1000) - now);
  const label = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  return (
    <span data-testid="hold-timer" className="font-mono font-bold tabular-nums">
      {label}
    </span>
  );
}

/** One booking / event / closure, spanning its exact minutes on the table's column. */
function Bar({ bar }: { bar: GridBar }) {
  const { background, edge, text } = barStyle(bar);
  const twoLines = bar.lengthMin >= 30;
  // Holds show their countdown instead of the time range (the range is in the tooltip).
  const detail = bar.holdExpiresAt ? <>frees in <HoldCountdown expiresAt={bar.holdExpiresAt} /></> : bar.detail;
  return (
    <div
      title={bar.title}
      data-testid={`bar-${bar.kind}-${bar.table}`}
      className="pointer-events-auto absolute inset-x-[3px] overflow-hidden rounded-[7px] px-1.5 shadow-[0_2px_10px_rgba(0,0,0,.35)]"
      style={{
        top: `calc(${rows(bar.offsetMin)} + 1px)`,
        height: `max(10px, calc(${rows(bar.lengthMin)} - 2px))`,
        background,
        color: text,
        borderLeft: `3px solid ${edge}`,
      }}
    >
      {twoLines ? (
        <div className="flex h-full flex-col justify-start pt-1 leading-tight">
          <span className="truncate text-[11.5px] font-bold">{bar.label}</span>
          <span className="truncate font-mono text-[9.5px] opacity-90">{detail}</span>
        </div>
      ) : (
        <div className="flex h-full items-center truncate text-[10.5px] leading-none">
          <span className="truncate">
            <b>{bar.label}</b>
            <span className="font-mono text-[9.5px] opacity-90"> · {detail}</span>
          </span>
        </div>
      )}
    </div>
  );
}
