import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../config";
import { clubJsonLd, jsonLdScript } from "../structuredData";

describe("clubJsonLd (Google search details)", () => {
  const ld = clubJsonLd(DEFAULT_CONFIG, "https://smashers-arena.netlify.app/");

  it("has the club's name, address, phone and links", () => {
    expect(ld["@type"]).toBe("SportsActivityLocation");
    expect(ld.name).toBe("Smashers Table Tennis Club");
    expect(ld.url).toBe("https://smashers-arena.netlify.app/");
    expect((ld.address as Record<string, string>).streetAddress).toBe("2nd Floor, 336-K2, Chashma Road, Wapda Town, Lahore");
    expect(ld.telephone).toBe("+92 370 7350426");
    expect(ld.sameAs).toContain("https://www.instagram.com/smashers_tt");
    expect(ld.priceRange).toBe("Rs 1,000–1,400 per hour");
  });

  it("groups the weekly hours, past midnight as early-morning times", () => {
    expect(ld.openingHoursSpecification).toEqual([
      { "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday"], opens: "15:00", closes: "01:00" },
      { "@type": "OpeningHoursSpecification", dayOfWeek: ["Friday", "Saturday", "Sunday"], opens: "15:00", closes: "04:00" },
    ]);
  });

  it("escapes < so the script tag can't be closed early", () => {
    expect(jsonLdScript({ a: "</script>" })).not.toContain("</script>");
  });
});
