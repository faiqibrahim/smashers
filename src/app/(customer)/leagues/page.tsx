import type { Metadata } from "next";
import { CustomerSurface } from "@/components/customer";

export const metadata: Metadata = {
  title: "Rankings & league results · Smashers Table Tennis Club",
  description: "Overall Ranking League standings — points from every league added up — and the full results of each league.",
};

/** The Ranking League page: Top 5, overall ranking, previous leagues + standings (from the sheet). */
export default function LeaguesRoute() {
  return <CustomerSurface page="leagues" />;
}
