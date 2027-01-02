import { describe, expect, it } from "vitest";
import { createAlerter, errorText, MAX_PER_DAY } from "../alerts";
import type { KV } from "../storage";

function memKV(): KV {
  const m = new Map<string, unknown>();
  return {
    getJSON: async <T,>(k: string) => (m.has(k) ? (m.get(k) as T) : null),
    setJSON: async (k, v) => void m.set(k, v),
    delete: async (k) => void m.delete(k),
    putFile: async () => {},
    getFile: async () => null,
  };
}

function setup(opts: { apiKey?: string; to?: string } = { apiKey: "k", to: "club@example.com" }) {
  const sent: { subject: string; text: string; to: string[] }[] = [];
  let t = Date.parse("2026-12-28T10:00:00Z");
  const alert = createAlerter({
    ...opts,
    kv: memKV(),
    site: "https://example.netlify.app",
    today: () => "2026-12-28",
    now: () => t,
    send: (async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch,
  });
  return { alert, sent, advance: (ms: number) => (t += ms) };
}

describe("email alerts", () => {
  it("sends nothing unless the key and address are set", async () => {
    const { alert, sent } = setup({});
    await alert("Server error", "x");
    expect(sent).toHaveLength(0);
  });

  it("sends once per subject per 30 minutes, to every address", async () => {
    const { alert, sent, advance } = setup({ apiKey: "k", to: "a@example.com, b@example.com" });
    await alert("Server error", "GET /api/bookings: boom");
    await alert("Server error", "again");
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("Smashers site: Server error");
    expect(sent[0].to).toEqual(["a@example.com", "b@example.com"]);
    expect(sent[0].text).toContain("GET /api/bookings: boom");
    advance(31 * 60_000);
    await alert("Server error", "later");
    expect(sent).toHaveLength(2);
  });

  it("stops after the daily limit", async () => {
    const { alert, sent } = setup();
    for (let i = 0; i < MAX_PER_DAY + 5; i++) await alert(`Problem ${i}`);
    expect(sent).toHaveLength(MAX_PER_DAY);
  });

  it("never puts phone numbers in an email", () => {
    expect(errorText(new Error("Send to +92 300 1234567 failed"))).toBe("Send to ••• failed");
    expect(errorText(new Error("recipient 923001234567 not allowed"))).not.toMatch(/\d{7}/);
  });
});
