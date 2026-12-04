import type { NextRequest } from "next/server";
import { getService, handle, json } from "@/server/http";
import { getKV } from "@/server/storage";

export const dynamic = "force-dynamic";

/** Run a step with a deadline; report how long it took or why it failed. */
async function timed(step: () => Promise<unknown>, ms = 6000): Promise<{ ok: boolean; ms: number; error?: string }> {
  const t = Date.now();
  try {
    await Promise.race([
      step(),
      new Promise((_, reject) => setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms)),
    ]);
    return { ok: true, ms: Date.now() - t };
  } catch (e) {
    return { ok: false, ms: Date.now() - t, error: e instanceof Error ? e.message.slice(0, 160) : "error" };
  }
}

/**
 * Deploy smoke check: `{ backend: "sheets", ok: true }` when the service account
 * can read the sheet. `?deep=1` also times private storage (Netlify Blobs) and
 * outbound reach to Meta's API. Deliberately reveals no config details.
 */
export const GET = handle(async (req: NextRequest) => {
  if (req.nextUrl.searchParams.get("deep") === "1") {
    const sheet = await timed(() => getService().getConfig());
    const storage = await timed(async () => {
      const kv = await getKV();
      await kv.setJSON("health/ping", { at: Date.now() });
      await kv.getJSON("health/ping");
    });
    // A first-time login reads keys that don't exist yet (no rate-limit history).
    const storageMissing = await timed(async () => {
      const kv = await getKV();
      await kv.getJSON(`health/missing-${Date.now()}`);
    });
    // Diagnostic: the same missing-key read with the store's default (eventual) consistency.
    const eventualMissing = process.env.NETLIFY || process.env.SITE_ID
      ? await timed(async () => {
          const { getStore } = await import("@netlify/blobs");
          await getStore("smashers-health").get(`missing-${Date.now()}`);
        })
      : null;
    const meta = await timed(() => fetch("https://graph.facebook.com/v21.0/", { cache: "no-store" }));
    return json({
      backend: "sheets",
      ok: sheet.ok && storage.ok && storageMissing.ok,
      sheet,
      storage,
      storageMissing,
      eventualMissing,
      meta,
    });
  }
  try {
    await getService().getConfig();
    return json({ backend: "sheets", ok: true });
  } catch {
    return json({ backend: "sheets", ok: false }, 503);
  }
});
