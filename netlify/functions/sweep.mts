/**
 * Netlify Scheduled Function: every minute, expire unpaid holds and auto-confirm
 * payments staff didn't answer within 15 minutes (docs/14-whatsapp-booking.md).
 * Scheduled functions only run on the published production deploy.
 */
const sweep = async () => {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.warn("[sweep] URL or CRON_SECRET missing; skipping");
    return new Response("skipped", { status: 200 });
  }
  const res = await fetch(`${base}/api/cron/sweep`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
  const text = await res.text();
  console.info(`[sweep] ${res.status} ${text}`);
  return new Response(text, { status: res.status });
};

export default sweep;
export const config = { schedule: "* * * * *" };
