/**
 * Overall rankings + league standings from what staff type in the sheet
 * (client, 2026-12-25): the Leagues tab (one row per league) and League Results
 * (one row per player per league: position, player, phone, points). Points are
 * the club's own — nothing is awarded here; this only adds them up.
 *
 * A player is the same person across leagues by **phone** when the row has one
 * (the reliable link to their account + photo), otherwise by their name
 * (case / spaces ignored). Pure + unit-tested; the server attaches photos and
 * strips phones before anything reaches the browser.
 */

import type { League, LeagueBoard, LeagueResult, LeagueStanding, RankedPlayer } from "@/types";

/** The key that makes two result rows the same player. */
export function playerKey(r: Pick<LeagueResult, "phone" | "player">): string {
  const phone = r.phone.replace(/\D/g, "");
  if (phone) return `p:${phone.replace(/^92/, "0")}`;
  return `n:${r.player.trim().replace(/\s+/g, " ").toLowerCase()}`;
}

/**
 * Build the page. `photoFor` gives a player's photo URL from a result row (by
 * phone, else exact account name), or undefined.
 */
export function buildLeagueBoard(
  leagues: League[],
  results: LeagueResult[],
  photoFor: (r: LeagueResult) => string | undefined = () => undefined,
): LeagueBoard {
  const known = new Map(leagues.map((l) => [l.id, l]));
  // Results for a league that isn't in the Leagues tab still count, under its id.
  for (const r of results) {
    if (!known.has(r.leagueId)) known.set(r.leagueId, { id: r.leagueId, name: r.leagueId, dateISO: "", note: "" });
  }
  const rows = results.filter((r) => r.player.trim() && r.leagueId);

  // Newest first: by date, then by the Leagues tab order (later rows newer).
  const order = [...known.values()];
  const idx = new Map(order.map((l, i) => [l.id, i]));
  const byNewest = (a: League, b: League) =>
    (b.dateISO || "").localeCompare(a.dateISO || "") || idx.get(b.id)! - idx.get(a.id)!;

  // Players: total points, leagues played, best finish, display name (from their latest league).
  const players = new Map<string, { name: string; points: number; leagues: Set<string>; best: number; photo?: string; at: League }>();
  for (const r of rows) {
    const key = playerKey(r);
    const league = known.get(r.leagueId)!;
    const p = players.get(key);
    const photo = photoFor(r);
    if (!p) {
      players.set(key, { name: r.player.trim(), points: r.points, leagues: new Set([r.leagueId]), best: r.position, photo, at: league });
      continue;
    }
    p.points += r.points;
    p.leagues.add(r.leagueId);
    if (r.position > 0 && (p.best === 0 || r.position < p.best)) p.best = r.position;
    if (!p.photo && photo) p.photo = photo;
    if (byNewest(league, p.at) < 0) {
      p.at = league;
      p.name = r.player.trim();
    }
  }

  const sorted = [...players.values()].sort(
    (a, b) => b.points - a.points || (a.best || 999) - (b.best || 999) || a.name.localeCompare(b.name),
  );
  // Tied points share a rank (1, 2, 2, 4).
  const ranking: RankedPlayer[] = [];
  sorted.forEach((p, i) => {
    const prev = ranking[i - 1];
    ranking.push({
      rank: prev && prev.points === round(p.points) ? prev.rank : i + 1,
      name: p.name,
      points: round(p.points),
      leagues: p.leagues.size,
      best: p.best,
      ...(p.photo ? { photo: p.photo } : {}),
    });
  });

  const summaries = order
    .filter((l) => rows.some((r) => r.leagueId === l.id))
    .sort(byNewest)
    .map((l) => {
      const standings: LeagueStanding[] = rows
        .filter((r) => r.leagueId === l.id)
        .sort((a, b) => (a.position || 999) - (b.position || 999) || b.points - a.points || a.player.localeCompare(b.player))
        .map((r) => {
          const photo = players.get(playerKey(r))?.photo;
          return { position: r.position, name: r.player.trim(), points: round(r.points), ...(photo ? { photo } : {}) };
        });
      return {
        ...l,
        players: standings.length,
        winner: standings.find((s) => s.position === 1)?.name ?? "",
        standings,
      };
    });

  return { ranking, leagues: summaries };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** "AK" for "Ali Khan" (avatar placeholder). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}
