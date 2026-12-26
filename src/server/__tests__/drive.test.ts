import { describe, it, expect } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { createDriveClient } from "@/server/drive";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

/** A fake Google: token endpoint + Drive metadata/media per file id. */
function fakeGoogle(files: Record<string, { mimeType: string; size?: number; trashed?: boolean; thumb?: boolean } | 404>) {
  const calls: string[] = [];
  const impl = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return Response.json({ access_token: "t", expires_in: 3600 });
    }
    if (url.startsWith("https://lh3.example/")) {
      return new Response(new Uint8Array([9, 9]), { headers: { "content-type": "image/jpeg" } });
    }
    if (/\/files\?/.test(url)) {
      return Response.json({ files: Object.keys(files).map((id) => ({ id, name: `${id}.jpg` })) });
    }
    const id = /files\/([^?]+)/.exec(url)![1];
    const f = files[id];
    if (!f || f === 404) return new Response("nope", { status: 404 });
    if (url.includes("alt=media")) return new Response(new Uint8Array([1, 2, 3]));
    return Response.json({
      mimeType: f.mimeType,
      size: String(f.size ?? 3),
      trashed: !!f.trashed,
      ...(f.thumb ? { thumbnailLink: `https://lh3.example/${id}=s220` } : {}),
    });
  }) as typeof fetch;
  return { impl, calls };
}

describe("Drive client (site photos)", () => {
  it("serves images, refuses non-images / trashed / missing / too large, and caches", async () => {
    const g = fakeGoogle({
      photo: { mimeType: "image/jpeg" },
      sheet: { mimeType: "application/vnd.google-apps.spreadsheet" },
      old: { mimeType: "image/png", trashed: true },
      huge: { mimeType: "image/jpeg", size: 50 * 1024 * 1024 },
      gone: 404,
    });
    const drive = createDriveClient({ clientEmail: "robot@example.com", privateKey: pem }, g.impl);
    expect(await drive.getImage("photo")).toEqual({ data: new Uint8Array([1, 2, 3]), contentType: "image/jpeg" });
    for (const id of ["sheet", "old", "huge", "gone"]) expect(await drive.getImage(id)).toBeNull();
    const before = g.calls.length;
    await drive.getImage("photo");
    expect(g.calls.length).toBe(before); // served from memory
    // Read-only scope.
    expect(g.calls.filter((u) => u.includes("alt=media"))).toHaveLength(1);
  });

  it("a huge camera photo is served as Drive's 2000 px copy instead of the original", async () => {
    const g = fakeGoogle({
      big: { mimeType: "image/jpeg", size: 22 * 1024 * 1024, thumb: true },
      small: { mimeType: "image/jpeg", size: 1024 * 1024, thumb: true },
    });
    const drive = createDriveClient({ clientEmail: "robot@example.com", privateKey: pem }, g.impl);
    expect(await drive.getImage("big")).toEqual({ data: new Uint8Array([9, 9]), contentType: "image/jpeg" });
    expect(g.calls).toContain("https://lh3.example/big=s2000");
    expect(g.calls.some((u) => u.includes("big?alt=media"))).toBe(false); // the 22 MB original is never downloaded
    expect(await drive.getImage("small")).toEqual({ data: new Uint8Array([1, 2, 3]), contentType: "image/jpeg" });
  });

  it("lists shared photos (for file-name lookup) and caches the list", async () => {
    const g = fakeGoogle({ photo: { mimeType: "image/jpeg" } });
    const drive = createDriveClient({ clientEmail: "robot@example.com", privateKey: pem }, g.impl);
    expect(await drive.listImages()).toEqual([{ id: "photo", name: "photo.jpg" }]);
    await drive.listImages();
    expect(g.calls.filter((u) => /\/files\?/.test(u))).toHaveLength(1);
    expect(g.calls.find((u) => /\/files\?/.test(u))).toContain(encodeURIComponent("mimeType contains 'image/'"));
  });
});
