import { describe, it, expect } from "vitest";
import { money, moneyShort } from "@/lib/format";

describe("money", () => {
  it("formats with thousands separators", () => {
    expect(money(600)).toBe("Rs 600");
    expect(money(7500)).toBe("Rs 7,500");
    expect(money(0)).toBe("Rs 0");
    expect(money(1000000)).toBe("Rs 1,000,000");
  });
});

describe("moneyShort", () => {
  it("abbreviates thousands and drops trailing .0", () => {
    expect(moneyShort(600)).toBe("Rs 600");
    expect(moneyShort(7500)).toBe("Rs 7.5k");
    expect(moneyShort(1000)).toBe("Rs 1k");
    expect(moneyShort(900)).toBe("Rs 900");
    expect(moneyShort(1800)).toBe("Rs 1.8k");
  });
});
