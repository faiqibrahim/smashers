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

/** Demo login: the seeded player's phone + password. */
async function login(repo: SmashersRepository, phone = "03001234567") {
  return repo.login(phone, "smash");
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

describe("localAdapter — password login + WhatsApp-code sign-up / reset (demo)", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  it("logs in the seed user with phone + password; a wrong password fails", async () => {
    expect(await repo.login("0300-1234567", "nope")).toMatchObject({ ok: false, error: "bad-login" });
    const res = await repo.login("0300-1234567", "smash");
    expect(res.session).toMatchObject({ role: "user", phone: "03001234567" });
    expect(await repo.getSession()).not.toBeNull();
  });

  it("sign-up: code shown on screen, registered numbers refused", async () => {
    expect(await repo.requestCode("12345", "signup")).toMatchObject({ ok: false, error: "invalid-phone" });
    expect(await repo.requestCode("03001234567", "signup")).toMatchObject({ ok: false, error: "exists" });
    expect(await repo.phoneRegistered("03001234567")).toBe(true);
    const { devCode } = await repo.requestCode("03009998888", "signup");
    expect(devCode).toMatch(/^\d{6}$/);
    const form = { firstName: "Sara", lastName: "Malik", phone: "03009998888", email: "s@example.com", password: "secret1" };
    expect(await repo.register({ ...form, code: devCode === "123456" ? "654321" : "123456" })).toMatchObject({ ok: false, error: "bad-code" });
    const res = await repo.register({ ...form, code: devCode! });
    expect(res.session).toMatchObject({ phone: "03009998888", firstName: "Sara" });
    expect((await repo.login("03009998888", "secret1")).ok).toBe(true);
  });

  it("forgot password: code → verify → new password", async () => {
    expect(await repo.requestCode("03009998888", "reset")).toMatchObject({ ok: false, error: "not-found" });
    const { devCode } = await repo.requestCode("03001234567", "reset");
    expect((await repo.verifyResetCode("03001234567", devCode!)).ok).toBe(true);
    expect((await repo.resetPassword("newpass1")).ok).toBe(true);
    expect((await repo.login("03001234567", "smash")).ok).toBe(false);
    expect((await repo.login("03001234567", "newpass1")).ok).toBe(true);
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
  it("requires login, bills fee × chosen days, and a paid one waits for approval", async () => {
    const { repo } = makeRepo(); // 2026-06-28 is a Sunday
    const input = {
      phone: "03001234567",
      name: "Ali Khan",
      eventName: "group-training",
      dates: ["2026-07-04", "2026-07-05", "2026-07-01"], // Sat, Sun + a Wednesday (not an event day)
    };
    await expect(repo.createRegistration(input)).rejects.toThrow(/log in/i);
    await login(repo);
    await expect(repo.createRegistration(input)).rejects.toThrow(/payment screenshot/i);
    const reg = await repo.createRegistration(input, new Blob(["x"], { type: "image/png" }));
    expect(reg.id).toMatch(/^r/);
    expect(reg.createdAt).toBe("2026-06-28");
    expect(reg.status).toBe("awaiting");
    expect(reg.dates).toEqual(["2026-07-04", "2026-07-05"]);
    expect(reg.total).toBe(5000);
    expect(await repo.listRegistrations()).toHaveLength(1);
  });
});

describe("localAdapter — profile (demo)", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  it("reads + edits the logged-in user's details and session", async () => {
    expect(await repo.getProfile()).toBeNull();
    await login(repo);
    expect(await repo.getProfile()).toMatchObject({ phone: "03001234567" });
    const res = await repo.updateProfile({ firstName: "Aly", lastName: "Khan", email: "aly@example.com" });
    expect(res).toMatchObject({ ok: true, session: { firstName: "Aly" } });
    expect(await repo.getSession()).toMatchObject({ firstName: "Aly" });
    expect(await repo.getProfile()).toMatchObject({ firstName: "Aly", email: "aly@example.com" });
    await expect(repo.updateProfile({ firstName: "", lastName: "K", email: "a@b.co" })).rejects.toThrow();
  });

  it("changes the password with the current one", async () => {
    await login(repo);
    expect(await repo.changePassword("wrong", "newpass")).toEqual({ ok: false, error: "bad-password" });
    expect(await repo.changePassword("smash", "newpass")).toEqual({ ok: true });
    expect(await repo.login("03001234567", "smash")).toMatchObject({ ok: false });
    expect(await repo.login("03001234567", "newpass")).toMatchObject({ ok: true });
  });
});
