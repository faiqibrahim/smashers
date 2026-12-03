import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@/lib/config";
import { isLink, mapsEmbedSrc, ratingLine, reviewsHref, socialLinks, telHref } from "@/lib/contact";
import { fromTimeInput, toTimeInput } from "@/lib/time";

describe("contact links", () => {
  it("builds tel: links from typed numbers", () => {
    expect(telHref("+92 370 7350426")).toBe("tel:+923707350426");
    expect(telHref("0370-7350426")).toBe("tel:+923707350426");
    expect(telHref("0092 370 7350426")).toBe("tel:+923707350426");
  });

  it("lists IG / FB / YT / WA, hiding blank and '#'", () => {
    expect(socialLinks(DEFAULT_CONFIG).map((s) => s.key)).toEqual(["ig", "fb", "yt", "wa"]);
    const cfg = { ...DEFAULT_CONFIG, social: { ...DEFAULT_CONFIG.social, fb: "#", yt: " " } };
    expect(socialLinks(cfg).map((s) => s.key)).toEqual(["ig", "wa"]);
    expect(isLink("#")).toBe(false);
  });

  it("reviews link falls back to the Maps link", () => {
    expect(reviewsHref(DEFAULT_CONFIG)).toBe(DEFAULT_CONFIG.mapsUrl);
    expect(reviewsHref({ ...DEFAULT_CONFIG, reviewsUrl: "https://g.page/r/x/review" })).toBe("https://g.page/r/x/review");
  });

  it("encodes the keyless Maps embed query; blank hides it", () => {
    expect(mapsEmbedSrc(DEFAULT_CONFIG.mapsEmbedQuery)).toBe(
      "https://maps.google.com/maps?q=Smashers%20Table%20Tennis%20Club%2C%20336-K2%20Chashma%20Road%2C%20Wapda%20Town%2C%20Lahore&output=embed",
    );
    expect(mapsEmbedSrc("  ")).toBeNull();
  });

  it("rating line only when the owner set a rating", () => {
    expect(ratingLine(DEFAULT_CONFIG)).toBeNull();
    expect(ratingLine({ ...DEFAULT_CONFIG, googleRating: 4.8, googleReviews: 57 })).toEqual({
      rating: "4.8",
      reviews: "57 Google reviews",
    });
    expect(ratingLine({ ...DEFAULT_CONFIG, googleRating: 5, googleReviews: null })?.reviews).toBe("on Google");
  });
});

describe("time input", () => {
  it("round-trips exact minutes, rolling early-morning times over", () => {
    expect(toTimeInput(1086)).toBe("18:06");
    expect(toTimeInput(1470)).toBe("00:30");
    expect(fromTimeInput("18:06")).toBe(1086);
    expect(fromTimeInput("00:30")).toBe(1470);
    expect(fromTimeInput("")).toBeNull();
  });
});
