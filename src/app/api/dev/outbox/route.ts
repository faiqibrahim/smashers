import { json } from "@/server/http";
import { readOutbox } from "@/server/whatsapp";

export const dynamic = "force-dynamic";

/**
 * Dev only: WhatsApp messages the app would have sent (no WhatsApp credentials
 * configured) — e.g. password-reset codes. 404 in production.
 */
export async function GET() {
  if (process.env.NODE_ENV === "production") return json({ error: "not-found" }, 404);
  return json(readOutbox());
}
