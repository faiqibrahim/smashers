import type { NextRequest } from "next/server";
import { getService, handle, json } from "@/server/http";
import { safeEqual } from "@/server/crypto";

export const dynamic = "force-dynamic";

/** Expire unpaid holds + auto-confirm unanswered payments. Called every minute by netlify/functions/sweep. */
export const POST = handle(async (req: NextRequest) => {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || !safeEqual(got, secret)) return json({ error: "forbidden" }, 403);
  return json(await getService().sweep());
});
