import type { NextRequest } from "next/server";
import { getService, handle, json, whatsappEnv } from "@/server/http";
import { extractButtonTaps, parseButtonPayload, toWaId, verifyWebhookSignature } from "@/server/whatsapp";

export const dynamic = "force-dynamic";

/** Meta's one-time webhook verification handshake. */
export const GET = handle(async (req: NextRequest) => {
  const p = req.nextUrl.searchParams;
  const { verifyToken } = whatsappEnv();
  if (verifyToken && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === verifyToken) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("forbidden", { status: 403 });
});

/**
 * Incoming WhatsApp events. Only Confirm/Deny taps **from a staff approver
 * number** (`WHATSAPP_ADMIN_NUMBERS`) are acted on; everything is signature-checked. Always 200 for valid
 * signatures so Meta doesn't retry.
 */
export const POST = handle(async (req: NextRequest) => {
  const { appSecret, adminNumbers } = whatsappEnv();
  const raw = await req.text();
  if (!appSecret || !verifyWebhookSignature(raw, req.headers.get("x-hub-signature-256"), appSecret)) {
    return json({ error: "forbidden" }, 403);
  }
  const admins = new Set(adminNumbers.map(toWaId));
  for (const tap of extractButtonTaps(JSON.parse(raw))) {
    const parsed = parseButtonPayload(tap.payload);
    if (!parsed || !admins.has(tap.from)) continue;
    await getService().decide(parsed.bookingId, parsed.decision, "admin");
  }
  return json({ ok: true });
});
