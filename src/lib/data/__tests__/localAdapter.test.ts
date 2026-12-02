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

  it("rejects a guest booking on a phone that has an account, unless logged in as it", async () => {
    const [user] = await repo.listUsers(); // seeded demo member
    const [existing] = await repo.listBookings();
    const input = { ...existing, id: undefined, phone: user.phone };
    await expect(repo.createBooking(input)).rejects.toThrow(/already has an account/);
    expect(await repo.phoneRegistered(user.phone)).toBe(true);
    await repo.login(user.phone, user.password!);
    await expect(repo.createBooking(input)).resolves.toMatchObject({ phone: user.phone });
  });

  it("mints distinct ids for bookings created in the same millisecond", async () => {
    const [existing] = await repo.listBookings();
    const guest = { ...existing, id: undefined, phone: "03119998888" };
    const a = await repo.createBooking(guest);
    const b = await repo.createBooking(guest);
    expect(a.id).toMatch(/^b/);
    expect(a.id).not.toBe(b.id);
  });

  it("creates a booking with generated id and createdAt", async () => {
    const created = await repo.createBooking({
      phone: "03119998888", // not a member (the seeded demo user owns 03001234567)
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
      password: "pw",
    });
    expect(res.ok).toBe(true);
    expect(await repo.getUser("03009998888")).toMatchObject({ password: "pw" });
  });

  it("rejects registering an existing member's phone", async () => {
    expect(
      await repo.register({
        firstName: "X",
        lastName: "Y",
        phone: "03001234567",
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
      password: "now",
    });
    expect(res.ok).toBe(true);
    expect(await repo.getUser("03007776666")).toMatchObject({ password: "now" });
    // No duplicate user created.
    expect(
      (await repo.listUsers()).filter((u) => u.phone === "03007776666"),
    ).toHaveLength(1);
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
