import type { NextRequest } from "next/server";
import { getCaller, getService, handle, json } from "@/server/http";
import { HttpError } from "@/server/service";

export const dynamic = "force-dynamic";

/** The logged-in customer's own profile (or `null`). */
export const GET = handle(async (req: NextRequest) => json(await getService().getProfile(getCaller(req))));

/**
 * Name / email can't be changed online (client, 2026-12-25) — only the
 * password (`api/auth/password`). The club edits them in the sheet.
 */
export const PATCH = handle(async () => {
  throw new HttpError(403, "forbidden", "Your name and email can't be changed online. Please contact the club.");
});
