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

describe("localAdapter — bookings", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  it("requires a logged-in account and books as that account", async () => {
    const [user] = await repo.listUsers(); // seeded demo member
    const [existing] = await repo.listBookings();
    const input = { ...existing, id: undefined, phone: "03119998888", firstName: "X" };
    await expect(repo.createBooking(input)).rejects.toThrow(/log in/i);
    await repo.login(user.phone, user.password!);
    await expect(repo.createBooking(input)).resolves.toMatchObject({ phone: user.phone, firstName: "Ali" });
  });

  it("mints distinct ids for bookings created in the same millisecond", async () => {
    await repo.login("03001234567", "smash");
    const [existing] = await repo.listBookings();
    const guest = { ...existing, id: undefined, phone: "03119998888" };
    const a = await repo.createBooking(guest);
    const b = await repo.createBooking(guest);
    expect(a.id).toMatch(/^b/);
    expect(a.id).not.toBe(b.id);
  });

  it("creates a booking with generated id and createdAt", async () => {
    await repo.login("03001234567", "smash");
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

describe("localAdapter — auth", () => {
  let repo: SmashersRepository;
  beforeEach(() => ({ repo } = makeRepo()));

  it("logs in the seed user with correct credentials", async () => {
    const res = await repo.login("03001234567", "smash");
    expect(res.ok).toBe(true);
    expect(res.session).toMatchObject({ role: "user", phone: "03001234567" });
    expect(await repo.getSession()).not.toBeNull();
  });

  it("rejects wrong password and unknown phone", async () => {
    expect(await repo.login("03001234567", "wrong")).toMatchObject({
      ok: false,
      error: "bad-password",
    });
    expect(await repo.login("00000000000", "x")).toMatchObject({
      ok: false,
      error: "not-found",
    });
  });

  it("registers a new member and starts a session", async () => {
    const res = await repo.register({
      firstName: "Sara",
      lastName: "Malik",
      phone: "03009998888",
      email: "sara@example.com",
      password: "pw",
    });
    expect(res.ok).toBe(true);
    expect(await repo.getUser("03009998888")).toMatchObject({ password: "pw", email: "sara@example.com" });
  });

  it("rejects registering an existing member's phone", async () => {
    expect(
      await repo.register({
        firstName: "X",
        lastName: "Y",
        phone: "03001234567",
        email: "x@example.com",
        password: "pw",
      }),
    ).toMatchObject({ ok: false, error: "exists" });
  });

  it("upgrades a walk-in (no password) to a member in place", async () => {
    await repo.saveUser({
      firstName: "Walk",
      lastName: "In",
      phone: "03007776666",
      password: null,
      walkIn: true,
    });
    const res = await repo.register({
      firstName: "Walk",
      lastName: "In",
      phone: "03007776666",
      email: "walk@example.com",
      password: "now",
    });
    expect(res.ok).toBe(true);
    expect(await repo.getUser("03007776666")).toMatchObject({ password: "now" });
    // No duplicate user created.
    expect(
      (await repo.listUsers()).filter((u) => u.phone === "03007776666"),
    ).toHaveLength(1);
  });

  it("forgot password: demo code resets the password and logs in", async () => {
    const res = await repo.requestPasswordReset("03001234567");
    expect(res.ok).toBe(true);
    expect(res.devCode).toMatch(/^\d{6}$/);
    expect(await repo.resetPassword("03001234567", "000000" === res.devCode ? "111111" : "000000", "new"))
      .toMatchObject({ ok: false, error: "bad-code" });
    const ok = await repo.resetPassword("03001234567", res.devCode!, "new");
    expect(ok.ok).toBe(true);
    expect((await repo.login("03001234567", "new")).ok).toBe(true);
    // Unknown phones get the same generic answer, without a code.
    const unknown = await repo.requestPasswordReset("03110000000");
    expect(unknown).toMatchObject({ ok: true, message: res.message });
    expect(unknown.devCode).toBeUndefined();
  });

  it("wipes a non-customer session on read", async () => {
    await repo.setSession({
      role: "admin",
      phone: "x",
      firstName: "A",
      lastName: "B",
    } as never);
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
    await repo.login("03001234567", "smash");
    const reg = await repo.createRegistration(input);
    expect(reg.id).toMatch(/^r/);
    expect(reg.createdAt).toBe("2026-06-28");
    expect(reg.status).toBe("confirmed");
    expect(reg.dates).toEqual(["2026-07-04", "2026-07-05"]);
    expect(reg.total).toBe(5000);
    expect(await repo.listRegistrations()).toHaveLength(1);
  });
});
