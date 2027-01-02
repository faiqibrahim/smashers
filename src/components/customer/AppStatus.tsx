"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";

/**
 * App-like helpers (client, 2027-01-02):
 *  - "New version ready · Update": the page compares its build with
 *    `/api/version` when it comes back to the screen and every 10 minutes —
 *    an installed app (or a tab left open) otherwise keeps the old version;
 *  - "You're offline" bar while there's no internet (data refreshes on return);
 *  - pull down to refresh in the installed app (it has no browser reload button):
 *    refetches the free times, bookings, rankings… without reloading the page.
 */
export function AppStatus() {
  const qc = useQueryClient();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [update, setUpdate] = useState(false);

  // ── New version ──
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    const mine = process.env.NEXT_PUBLIC_BUILD_ID;
    if (!mine) return;
    let last = 0;
    const check = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      fetch("/api/version", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((v: { build?: string } | null) => {
          if (v?.build && v.build !== mine) setUpdate(true);
        })
        .catch(() => {});
    };
    const first = setTimeout(check, 8000);
    const every = setInterval(check, 10 * 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(first);
      clearInterval(every);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  // ── Back online: fresh data ──
  const wasOffline = useRef(false);
  useEffect(() => {
    if (!online) wasOffline.current = true;
    else if (wasOffline.current) {
      wasOffline.current = false;
      void qc.invalidateQueries();
    }
  }, [online, qc]);

  // ── Pull to refresh (installed app only) ──
  const refresh = useCallback(async () => {
    await Promise.all([qc.refetchQueries({ type: "active" }), new Promise((r) => setTimeout(r, 600))]);
  }, [qc]);
  const pull = usePullToRefresh(refresh);

  return (
    <>
      {pull.visible && (
        <div
          aria-hidden
          data-testid="pull-refresh"
          className="pointer-events-none fixed inset-x-0 top-0 z-[95] flex justify-center"
          style={{ transform: `translateY(${pull.offset}px)`, transition: pull.dragging ? "none" : "transform .25s ease" }}
        >
          <span
            className={`mt-[calc(env(safe-area-inset-top)+8px)] flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#17171c] shadow-[0_8px_24px_rgba(0,0,0,.5)] ${pull.refreshing ? "animate-spin" : ""}`}
            style={{ opacity: Math.min(1, pull.offset / 40) }}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--orange)" strokeWidth="2.4" strokeLinecap="round" style={{ transform: pull.refreshing ? undefined : `rotate(${pull.offset * 3}deg)` }}>
              <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4" />
            </svg>
          </span>
        </div>
      )}

      {!online && (
        <div
          role="status"
          data-testid="offline-bar"
          className="fixed inset-x-0 top-0 z-[96] animate-[sm-fade-in_0.2s_ease-out] bg-[#3a2a12] px-4 pb-2 pt-[calc(env(safe-area-inset-top)+8px)] text-center text-[13px] font-semibold text-[#ffd9a8]"
        >
          You&apos;re offline — check your internet. Free times and bookings update when you&apos;re back.
        </div>
      )}

      {update && (
        <div
          role="status"
          data-testid="update-bar"
          className="fixed inset-x-3 bottom-[calc(var(--tabbar-h)+12px)] z-[96] mx-auto flex max-w-[440px] animate-[sm-rise_0.25s_ease-out] items-center gap-3 rounded-2xl border border-[rgba(255,94,26,0.35)] bg-[#17171c] p-3 pl-4 shadow-[0_16px_40px_rgba(0,0,0,.55)] motion-reduce:animate-none"
        >
          <span className="flex-1 text-[14px] font-semibold text-[var(--text)]">New version ready</span>
          <button type="button" onClick={() => setUpdate(false)} className="px-2 py-2 text-[13px] text-[#9d9da6]">
            Later
          </button>
          <button
            type="button"
            data-testid="update-now"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-[var(--orange)] px-4 py-2.5 text-[14px] font-bold text-[#0a0a0c]"
          >
            Update
          </button>
        </div>
      )}
    </>
  );
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

const PULL_AT = 70; // px the indicator must travel to refresh
const MAX = 110;

/** Pull down at the top of the page (installed app only; not inside a window or the menu). */
function usePullToRefresh(onRefresh: () => Promise<void>) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<number | null>(null);
  const live = useRef({ offset: 0, refreshing: false });

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone) return;

    const set = (v: number) => {
      live.current.offset = v;
      setOffset(v);
    };
    const onStart = (e: TouchEvent) => {
      if (live.current.refreshing || e.touches.length !== 1 || window.scrollY > 0) return;
      const t = e.target as Element | null;
      if (t?.closest?.('[role=dialog],[role=alertdialog],[aria-modal=true],[data-testid=site-menu-layer],[data-no-pull]')) return;
      start.current = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current == null) return;
      const dy = e.touches[0].clientY - start.current;
      if (dy <= 0 || window.scrollY > 0) {
        start.current = null;
        setDragging(false);
        set(0);
        return;
      }
      setDragging(true);
      set(Math.min(MAX, dy * 0.5)); // resistance
    };
    const onEnd = async () => {
      if (start.current == null) return;
      start.current = null;
      setDragging(false);
      if (live.current.offset < PULL_AT) return set(0);
      live.current.refreshing = true;
      setRefreshing(true);
      set(PULL_AT - 10);
      navigator.vibrate?.(10);
      try {
        await onRefresh();
      } finally {
        live.current.refreshing = false;
        setRefreshing(false);
        set(0);
      }
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [onRefresh]);

  return { offset, dragging, refreshing, visible: offset > 0 || refreshing };
}
