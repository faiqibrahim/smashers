import { describe, it, expect } from "vitest";
import { hashPassword, signToken, verifyPassword, verifyToken } from "@/server/crypto";

describe("password hashing", () => {
  it("verifies the right password only, with a unique salt per hash", async () => {
    const h = await hashPassword("smash");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(h).not.toContain("smash");
    expect(await verifyPassword("smash", h)).toBe(true);
    expect(await verifyPassword("Smash", h)).toBe(false);
    expect(await hashPassword("smash")).not.toBe(h);
  });

  it("rejects malformed stored hashes", async () => {
    expect(await verifyPassword("smash", "smash")).toBe(false);
    expect(await verifyPassword("smash", "")).toBe(false);
  });
});

describe("signed tokens", () => {
  const secret = "test-secret";
  const now = Date.UTC(2026, 11, 2);

  it("round-trips a payload", () => {
    const t = signToken({ phone: "0300" }, secret, 60, now);
    expect(verifyToken<{ phone: string }>(t, secret, now)?.phone).toBe("0300");
  });

  it("rejects tampering, wrong secrets and expiry", () => {
    const t = signToken({ phone: "0300" }, secret, 60, now);
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ phone: "0999", exp: 9e9 })).toString("base64url");
    expect(verifyToken(`${forged}.${sig}`, secret, now)).toBeNull();
    expect(verifyToken(`${body}.${sig}`, "other", now)).toBeNull();
    expect(verifyToken(t, secret, now + 61_000)).toBeNull();
    expect(verifyToken(undefined, secret, now)).toBeNull();
  });
});
