import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createRestAdapter, OFFLINE_CODE } from "@/lib/data/restAdapter";

describe("rest adapter without internet", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a request that never reaches the server → a clear offline message (writes: check My bookings)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const api = createRestAdapter();
    const read = await api.getConfig().catch((e: unknown) => e);
    expect(read).toBeInstanceOf(ApiError);
    expect((read as ApiError).code).toBe(OFFLINE_CODE);
    expect((read as ApiError).message).toMatch(/No internet connection/);
    const write = await api.login("03001234567", "secret").catch((e: unknown) => e);
    expect((write as ApiError).code).toBe(OFFLINE_CODE);
    expect((write as ApiError).message).toMatch(/My bookings/);
  });
});
