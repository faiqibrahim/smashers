import type { NextRequest } from "next/server";
import { body, devOutboxEnabled, getService, handle, json } from "@/server/http";
import { parseButtonPayload } from "@/server/whatsapp";

export const dynamic = "force-dynamic";

/** Dev only: simulate staff tapping Confirm/Deny (`{ payload: "confirm:<bookingId>" }`). */
export const POST = handle(async (req: NextRequest) => {
  if (!devOutboxEnabled()) return json({ error: "not-found" }, 404);
  const parsed = parseButtonPayload((await body<{ payload: string }>(req)).payload ?? "");
  if (!parsed) return json({ error: "bad-request", message: "payload must be confirm:<id> or deny:<id>" }, 400);
  return json(await getService().decide(parsed.bookingId, parsed.decision, "admin"));
});
