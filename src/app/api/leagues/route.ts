import { getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/**
 * The Leagues page: overall ranking (points added up across every league) and
 * each league's standings, from the sheet's Leagues + League Results tabs.
 * Public — names, points and photos only (no phone numbers).
 */
export const GET = handle(async () => {
  const res = json(await getService().getLeagueBoard());
  // Staff edits show within about a minute.
  res.headers.set("cache-control", "public, max-age=30, s-maxage=60, stale-while-revalidate=300");
  return res;
});
