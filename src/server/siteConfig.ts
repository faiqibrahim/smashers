import "server-only";
import type { Config, LeagueBoard } from "@/types";
import { getService } from "@/server/http";

/**
 * The sheet's config for a page built ahead (home, Rankings): texts, prices and
 * photos go into the page itself, so the first paint already shows the owner's
 * texts — no default flashing and then changing (client, 2027-01-02). The browser
 * still asks for the live config straight away. `null` in demo mode or when the
 * sheet is slow / not set up (the page then loads it in the browser as before).
 */
export function siteConfig(): Promise<Config | null> {
  return fromSheet(() => getService().getConfig());
}

/** The Rankings board for the page built ahead (no "Loading the rankings…" first). */
export function siteLeagues(): Promise<LeagueBoard | null> {
  return fromSheet(() => getService().getLeagueBoard());
}

async function fromSheet<T>(read: () => Promise<T>): Promise<T | null> {
  if (process.env.NEXT_PUBLIC_DATA_BACKEND !== "sheets") return null;
  try {
    return await Promise.race([
      read(),
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
    ]);
  } catch {
    return null;
  }
}
