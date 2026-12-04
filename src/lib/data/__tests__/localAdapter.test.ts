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

/** Demo login: the "WhatsApp" code is handed back as `devCode`. */
async function login(repo: SmashersRepository, phone = "03001234567") {
  const { devCode } = await repo.requestLoginCode(phone);
  return repo.verifyLoginCode(phone, devCode!);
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

describe("localAdapter — bookings", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  it("requires a logged-in account and books as that account", async () => {
    const [user] = await repo.listUsers(); // seeded demo member
    const [existing] = await repo.listBookings();
    const input = { ...existing, id: undefined, phone: "03119998888", firstName: "X" };
    await expect(repo.createBooking(input)).rejects.toThrow(/log in/i);
    await login(repo, user.phone);
    await expect(repo.createBooking(input)).resolves.toMatchObject({ phone: user.phone, firstName: "Ali" });
  });

  it("mints distinct ids for bookings created in the same millisecond", async () => {
    await login(repo);
    const [existing] = await repo.listBookings();
    const guest = { ...existing, id: undefined, phone: "03119998888" };
    const a = await repo.createBooking(guest);
    const b = await repo.createBooking(guest);
    expect(a.id).toMatch(/^b/);
    expect(a.id).not.toBe(b.id);
  });

  it("creates a booking with generated id and createdAt", async () => {
    await login(repo);
    const created = await repo.createBooking({
      phone: "03001234567",
      firstName: "Ali",
      lastName: "Khan",
      tables: [1],
      dateISO: "2026-07-01",
      startMin: 1140,
      endMin: 1200,
      durLabel: "30 min",
      players: 2,
      total: 450,
      status: "confirmed",
    });
    expect(created.id).toMatch(/^b/);
    expect(created.createdAt).toBe("2026-06-28");
    // Customers hold first (10 minutes to pay), like the API.
    expect(created.status).toBe("held");
    const paid = await repo.submitPayment(created.id, new Blob(["x"], { type: "image/png" }));
    expect(paid.status).toBe("awaiting");
    expect(await repo.listBookings()).toHaveLength(4);
  });

  it("updates a booking and throws on unknown id", async () => {
    const updated = await repo.updateBooking("seed3", {
      status: "cancelled",
      cancelledBy: "user",
    });
    expect(updated.status).toBe("cancelled");
    const reread = (await repo.listBookings()).find((b) => b.id === "seed3");
    expect(reread?.cancelledBy).toBe("user");
    await expect(repo.updateBooking("nope", {})).rejects.toThrow();
  });
});

describe("localAdapter — WhatsApp-code login (demo)", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  it("logs in the seed user with the shown code; a wrong code fails", async () => {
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

  it("new numbers give name + email and are logged in (no password stored)", async () => {
    const { devCode } = await repo.requestLoginCode("03009998888");
    expect(await repo.verifyLoginCode("03009998888", devCode!)).toMatchObject({ ok: true, needsName: true });
    const res = await repo.completeSignup({ firstName: "Sara", lastName: "Malik", email: "s@example.com" });
    expect(res.session).toMatchObject({ phone: "03009998888", firstName: "Sara" });
    expect(await repo.getUser("03009998888")).toMatchObject({ password: null, email: "s@example.com" });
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
    // No passcode ships by default, so the gate can't unlock with an empty one.
    expect(await repo.verifyStaffPass("")).toBe(false);
    const cfg = await repo.getConfig();
    await repo.saveConfig({ ...cfg, staffPass: "smash123" });
    expect(await repo.verifyStaffPass("smash123")).toBe(true);
    expect(await repo.verifyStaffPass("nope")).toBe(false);
    expect(await repo.getStaffAuth()).toBe(false);
    await repo.setStaffAuth(true);
    expect(await repo.getStaffAuth()).toBe(true);
  });
});

describe("localAdapter — registrations", () => {
  it("requires login and bills fee × chosen days", async () => {
    const { repo } = makeRepo(); // 2026-06-28 is a Sunday
    const input = {
      phone: "03001234567",
      name: "Ali Khan",
      eventName: "group-training",
      dates: ["2026-07-04", "2026-07-05", "2026-07-01"], // Sat, Sun + a Wednesday (not an event day)
    };
    await expect(repo.createRegistration(input)).rejects.toThrow(/log in/i);
    await login(repo);
    const reg = await repo.createRegistration(input);
    expect(reg.id).toMatch(/^r/);
    expect(reg.createdAt).toBe("2026-06-28");
    expect(reg.status).toBe("confirmed");
    expect(reg.dates).toEqual(["2026-07-04", "2026-07-05"]);
    expect(reg.total).toBe(5000);
    expect(await repo.listRegistrations()).toHaveLength(1);
  });
});
