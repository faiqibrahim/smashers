"use client";

import { useText } from "./SiteText";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui";

/** Chrome / Edge / Samsung Internet's install prompt (not in the DOM types). */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // we show our own button
    deferred = e as InstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

/**
 * Registers the service worker (production builds only — in `npm run dev` it
 * removes any old one, so local code is never served from a cache). Mounted
 * once by the page.
 */
export function AppServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    } else {
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
    }
  }, []);
  return null;
}

type Mode = "installed" | "prompt" | "ios" | "manual";

function detect(): Mode {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return "installed";
  if (deferred) return "prompt";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return "manual";
}

/**
 * "Install app" button (client, 2026-12-26): Android / Chrome / Edge show the
 * browser's own install box; iPhone / iPad (no such box) and other browsers
 * get the steps ("Share → Add to Home Screen"). Hidden once the site is
 * opened as the installed app. Free — no app store.
 */
export function InstallAppButton({ className, onDone }: { className?: string; onDone?: () => void }) {
  const t = useText();
  const [mode, setMode] = useState<Mode | null>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const update = () => setMode(detect());
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  if (mode == null || mode === "installed") return null;

  const click = async () => {
    if (mode === "prompt" && deferred) {
      const ev = deferred;
      await ev.prompt();
      await ev.userChoice.catch(() => null);
      deferred = null;
      setMode(detect());
      onDone?.();
      return;
    }
    setHelp(true);
  };

  return (
    <>
      <button type="button" onClick={click} data-testid="install-app" className={className}>
        <span aria-hidden className="mr-2 inline-block align-[-3px]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
          </svg>
        </span>
        {t("install.button")}
      </button>
      <Modal open={help} onClose={() => setHelp(false)} title="Add Smashers to your phone">
        <div className="text-[14.5px] leading-[1.6] text-[#c8c8cf]" data-testid="install-help">
          {mode === "ios" ? (
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Open this site in <b className="text-white">Safari</b>.
              </li>
              <li>
                Tap the <b className="text-white">Share</b> button (the square with an arrow ↑) at the bottom.
              </li>
              <li>
                Scroll down and tap <b className="text-white">Add to Home Screen</b>, then <b className="text-white">Add</b>.
              </li>
            </ol>
          ) : (
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Open this site in <b className="text-white">Chrome</b> (or Edge / Samsung Internet).
              </li>
              <li>
                Tap the browser menu <b className="text-white">⋮</b>.
              </li>
              <li>
                Tap <b className="text-white">Install app</b> or <b className="text-white">Add to Home screen</b>.
              </li>
            </ol>
          )}
          <p className="mt-4 text-[13px] text-[#9d9da6]">
            The Smashers icon appears on your home screen and opens the club straight away — free, no app store.
          </p>
        </div>
      </Modal>
    </>
  );
}
