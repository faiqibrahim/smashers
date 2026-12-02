import { describe, it, expect, beforeEach } from "vitest";
import { createLocalAdapter, createMemoryStorage } from "@/lib/data";
import type { SmashersRepository, StorageLike } from "@/lib/data";
import { DEFAULT_CONFIG } from "@/lib/config";

function makeRepo(): { repo: SmashersRepository; storage: StorageLike } {
  const storage = createMemoryStorage();
  // Fixed clock for deterministic seed dates.
  const repo = createLocalAdapter({
    storage,
    now: () => new Date(2026, 5, 28, 12, 0, 0), // 2026-06-28
  });
  return { repo, storage };
}

describe("localAdapter — first-run seeding", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  it("seeds the user and three bookings on first read", async () => {
    expect(await repo.listUsers()).toHaveLength(1);
    const bookings = await repo.listBookings();
    expect(bookings.map((b) => b.id)).toEqual(["seed1", "seed2", "seed3"]);
  });

  it("returns merged default config when none saved", async () => {
    expect(await repo.getConfig()).toEqual(DEFAULT_CONFIG);
  });
});

describe("localAdapter — bookings (hold → pay → confirm)", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  const input = (over: Record<string, unknown> = {}) => ({
    phone: "",
    firstName: "",
    lastName: "",
    tables: [1],
    dateISO: "2026-07-01",
    startMin: 1140,
    endMin: 1200,
    durLabel: "1 hr",
    players: 2,
    total: 450,
    status: "held" as const,
    ...over,
  });

  async function login(r: SmashersRepository) {
    const { devCode } = await r.requestLoginCode("03001234567");
    return r.verifyLoginCode("03001234567", devCode!);
  }

  it("requires login; holds as the session's customer for 10 minutes", async () => {
    await expect(repo.createBooking(input())).rejects.toThrow(/log in/i);
    await login(repo);
    const b = await repo.createBooking(input({ phone: "03119998888" }));
    expect(b).toMatchObject({ status: "held", phone: "03001234567", createdAt: "2026-06-28" });
    expect(Date.parse(b.holdExpiresAt!) - new Date(2026, 5, 28, 12).getTime()).toBe(10 * 60_000);
    expect(await repo.listBookings()).toHaveLength(4);
  });

  it("mints distinct ids for bookings created in the same millisecond", async () => {
    await login(repo);
    const a = await repo.createBooking(input());
    const b = await repo.createBooking(input({ tables: [2] }));
    expect(a.id).toMatch(/^b/);
    expect(a.id).not.toBe(b.id);
  });

  it("payment moves a held booking to awaiting (demo auto-confirms ~20s later)", async () => {
    await login(repo);
    const b = await repo.createBooking(input());
    const paid = await repo.submitPayment(b.id, new Blob(["x"], { type: "image/png" }));
    expect(paid.status).toBe("awaiting");
    await expect(repo.submitPayment(b.id, new Blob(["x"], { type: "image/png" }))).rejects.toThrow(/isn't waiting/);
  });

  it("updates a booking and throws on unknown id", async () => {
    const updated = await repo.updateBooking("seed3", { status: "cancelled", cancelledBy: "user" });
    expect(updated.status).toBe("cancelled");
    const reread = (await repo.listBookings()).find((b) => b.id === "seed3");
    expect(reread?.cancelledBy).toBe("user");
    await expect(repo.updateBooking("nope", {})).rejects.toThrow();
  });
});

describe("localAdapter — WhatsApp-code login (demo)", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  it("logs in the seed user with the shown code", async () => {
    const req = await repo.requestLoginCode("0300-1234567");
    expect(req).toMatchObject({ ok: true, phone: "03001234567" });
    expect(req.devCode).toMatch(/^\d{6}$/);
    const wrong = req.devCode === "123456" ? "654321" : "123456";
    expect(await repo.verifyLoginCode("03001234567", wrong)).toMatchObject({ ok: false, error: "bad-code" });
    const res = await repo.verifyLoginCode("03001234567", req.devCode!);
    expect(res.session).toMatchObject({ role: "user", phone: "03001234567" });
    expect(await repo.getSession()).not.toBeNull();
  });

  it("rejects non-mobile numbers", async () => {
    expect(await repo.requestLoginCode("12345")).toMatchObject({ ok: false, error: "invalid-phone" });
  });

  it("new numbers give a name and are logged in", async () => {
    const { devCode } = await repo.requestLoginCode("03009998888");
    expect(await repo.verifyLoginCode("03009998888", devCode!)).toMatchObject({ ok: true, needsName: true });
    const res = await repo.completeSignup("Sara", "Malik");
    expect(res.session).toMatchObject({ phone: "03009998888", firstName: "Sara" });
    expect(await repo.getUser("03009998888")).toMatchObject({ password: null });
  });

  it("wipes a non-customer session on read", async () => {
    await repo.setSession({ role: "admin", phone: "x", firstName: "A", lastName: "B" } as never);
    expect(await repo.getSession()).toBeNull();
  });
});

describe("localAdapter — staff gate", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  it("verifies the passcode against config and toggles auth", async () => {
    expect(await repo.verifyStaffPass("smash123")).toBe(true);
    expect(await repo.verifyStaffPass("nope")).toBe(false);
    expect(await repo.getStaffAuth()).toBe(false);
    await repo.setStaffAuth(true);
    expect(await repo.getStaffAuth()).toBe(true);
  });
});

describe("localAdapter — registrations", () => {
  it("creates a registration with defaults", async () => {
    const { repo } = makeRepo();
    const reg = await repo.createRegistration({
      phone: "03001234567",
      name: "Ali Khan",
      eventName: "Friday Night Smash",
    });
    expect(reg.id).toMatch(/^r/);
    expect(reg.createdAt).toBe("2026-06-28");
    expect(reg.status).toBe("confirmed");
    expect(await repo.listRegistrations()).toHaveLength(1);
  });
});
