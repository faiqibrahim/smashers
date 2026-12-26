import { devOutboxEnabled, handle, json } from "@/server/http";
import { lazyKV } from "@/server/storage";
import { readOutbox } from "@/server/whatsapp";

export const dynamic = "force-dynamic";

/** Dev only (DEV_OUTBOX=1, no real WhatsApp): messages the bot would have sent. */
export const GET = handle(async () => {
  if (!devOutboxEnabled()) return json({ error: "not-found" }, 404);
  return json(await readOutbox(lazyKV()));
});
