import type { NextRequest } from "next/server";
import type { QuoteRequest } from "@/lib/data/types";
import { body, getCaller, getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** The logged-in customer's price for a booking / event days, with the best discount (and promo code). */
export const POST = handle(async (req: NextRequest) =>
  json(await getService().quote(getCaller(req), await body<QuoteRequest>(req))),
);
