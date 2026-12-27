import type { KV } from "./storage";

/**
 * Email alerts when something breaks on the live site (client, 2026-12-28): an
 * unexpected server error, a WhatsApp message that couldn't be sent, the daily
 * message / code limit reached, an accounting post that failed. Sent through
 * Resend's free plan (https://resend.com — 3,000 emails a month) only when
 * `RESEND_API_KEY` + `ALERT_EMAIL` are set (Netlify, production) — otherwise
 * nothing is sent (local dev, staging, tests just log).
 *
 * Never floods: the same subject at most once per 30 minutes, and at most
 * `MAX_PER_DAY` emails a day. Alerts never throw (they can't break a request)
 * and carry no customer details — only what failed, where and when.
 */
export type Alert = (subject: string, detail?: string) => Promise<void>;

export const MAX_PER_DAY = 20;
const SAME_SUBJECT_MS = 30 * 60_000;

export function createAlerter(opts: {
  apiKey?: string;
  to?: string;
  from?: string;
  kv: KV;
  site: string;
  today: () => string;
  now?: () => number;
  send?: typeof fetch;
}): Alert {
  const { apiKey, to, kv, site, today } = opts;
  const now = opts.now ?? Date.now;
  const send = opts.send ?? fetch;
  const from = opts.from ?? "Smashers alerts <onboarding@resend.dev>";
  return async (subject, detail = "") => {
    console.error(`[alert] ${subject}${detail ? ` — ${detail}` : ""}`);
    if (!apiKey || !to) return;
    try {
      const key = `alerts/${today()}`;
      const log = (await kv.getJSON<{ count: number; last: Record<string, number> }>(key)) ?? { count: 0, last: {} };
      const t = now();
      if (log.count >= MAX_PER_DAY || t - (log.last[subject] ?? 0) < SAME_SUBJECT_MS) return;
      log.count += 1;
      log.last[subject] = t;
      await kv.setJSON(key, log);
      const when = new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" });
      const text = [
        `Something needs a look on ${site}`,
        "",
        subject,
        detail ? `\n${detail.slice(0, 1500)}` : "",
        "",
        `When: ${when} (Pakistan time)`,
        log.count >= MAX_PER_DAY ? `\nThis is the last alert today (limit ${MAX_PER_DAY}).` : "",
        "",
        "Health check: " + `${site}/api/health?deep=1`,
      ].join("\n");
      const res = await send("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: to.split(",").map((s) => s.trim()).filter(Boolean), subject: `Smashers site: ${subject}`, text }),
      });
      if (!res.ok) console.error(`[alert] email not sent (${res.status})`);
    } catch (e) {
      console.error("[alert] email not sent", e);
    }
  };
}

/** Short, safe text for an error (no stack, no request data). */
export function errorText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  // Phone numbers never go in an email (personal data).
  return m.replace(/\+?\d[\d\s-]{8,}\d/g, "•••").slice(0, 400);
}
