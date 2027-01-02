/**
 * Shrink a payment screenshot in the browser before upload. Phone screenshots
 * are often 3–8 MB; the host caps request bodies (~6 MB on Netlify, less after
 * multipart encoding), and big uploads are slow on mobile data. Anything the
 * browser can decode is redrawn at most `maxSide` px on its longest side as a
 * JPEG. Files it can't decode (e.g. HEIC outside Safari) or that are already
 * small are sent unchanged.
 */
export async function compressImage(file: File, { maxSide = 1800, quality = 0.82, minBytes = 600_000 } = {}): Promise<File> {
  if (typeof window === "undefined" || file.size < minBytes || !file.type.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
