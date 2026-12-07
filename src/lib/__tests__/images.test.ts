import { describe, it, expect } from "vitest";
import { driveFileId, imagesIn, imageSrc, resolveImage, type SiteImage } from "@/lib/images";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456";

describe("driveFileId: whatever the owner pastes", () => {
  it.each([
    [`https://drive.google.com/file/d/${ID}/view?usp=sharing`],
    [`https://drive.google.com/file/d/${ID}/view`],
    [`https://drive.google.com/open?id=${ID}`],
    [`https://drive.google.com/uc?export=view&id=${ID}`],
    [`https://drive.google.com/thumbnail?id=${ID}&sz=w1000`],
    [`  ${ID}  `],
  ])("%s", (link) => expect(driveFileId(link)).toBe(ID));

  it("nothing usable → null", () => {
    expect(driveFileId("")).toBeNull();
    expect(driveFileId("photo.jpg")).toBeNull();
    expect(driveFileId("https://example.com/x.png")).toBeNull();
  });
});

describe("resolveImage / imagesIn", () => {
  const images: SiteImage[] = [
    { id: "league-banner", fileId: ID, src: imageSrc(ID), group: "events", title: "League", order: 1 },
    { id: "slide-2", fileId: "2".repeat(30), src: imageSrc("2".repeat(30)), group: "slideshow", title: "", order: 2 },
    { id: "slide-1", fileId: "1".repeat(30), src: imageSrc("1".repeat(30)), group: "slideshow", title: "", order: 1 },
  ];
  it("an Images id (any case) or a Drive link → /api/images/<fileId>; anything else → ''", () => {
    expect(resolveImage("League-Banner", images)).toBe(`/api/images/${ID}`);
    expect(resolveImage(`https://drive.google.com/file/d/${"9".repeat(28)}/view`, images)).toBe(`/api/images/${"9".repeat(28)}`);
    expect(resolveImage("no-such-photo", images)).toBe("");
    expect(resolveImage("", images)).toBe("");
  });
  it("a group's photos in order", () => {
    expect(imagesIn(images, "Slideshow").map((i) => i.id)).toEqual(["slide-1", "slide-2"]);
  });
});
