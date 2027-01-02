import type { Metadata } from "next";
import { CustomerSurface } from "@/components/customer";
import { siteConfig, siteLeagues } from "@/server/siteConfig";

// Built ahead with the sheet's texts (like the home page); rebuilt at most every 5 minutes.
export const revalidate = 300;
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Rankings & league results · Smashers Table Tennis Club",
  description: "Overall Ranking League standings — points from every league added up — and the full results of each league.",
};

/** The Ranking League page: Top 5, overall ranking, previous leagues + standings (from the sheet). */
export default async function LeaguesRoute() {
  const [config, leagues] = await Promise.all([siteConfig(), siteLeagues()]);
  return <CustomerSurface page="leagues" initialConfig={config} initialLeagues={leagues} />;
}
