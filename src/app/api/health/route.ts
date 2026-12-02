import { getService, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/**
 * Deploy smoke check: `{ backend: "sheets", ok: true }` when the service account
 * can read the sheet. Deliberately reveals no config details.
 */
export const GET = handle(async () => {
  try {
    await getService().getConfig();
    return json({ backend: "sheets", ok: true });
  } catch {
    return json({ backend: "sheets", ok: false }, 503);
  }
});
