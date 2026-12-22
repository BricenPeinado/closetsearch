import type { Listing } from "@closetsearch/shared";

const side = 32;
const maxBytes = 8 * 1024 * 1024;
export const visualLimit = 96;

// An 8x8 color grid and local luminance differences retain coarse structure.
// The horizontal mirror also handles listings photographed in reverse.
export function descriptor(rgba: Uint8ClampedArray) {
  if (rgba.length !== side * side * 4) throw new Error("Unexpected thumbnail dimensions.");
  const features = new Float32Array(8 * 8 * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const dest = (Math.floor(y / 4) * 8 + Math.floor(x / 4)) * 4;
      for (let c = 0; c < 3; c++) features[dest + c] += rgba[i + c] / 16;
      if (x > 0) features[dest + 3] += Math.abs(rgba[i + 1] - rgba[i - 3]) / 16;
      if (y > 0) features[dest + 3] += Math.abs(rgba[i + 1] - rgba[i + 1 - 4 * side]) / 16;
    }
  return features;
}
export function distance(a: Float32Array, b: Float32Array) {
  let normal = 0,
    mirror = 0;
  for (let i = 0; i < a.length; i++) {
    const flipped = (i & ~31) + 28 - (i & 28) + (i & 3);
    normal += (a[i] - b[i]) ** 2;
    mirror += (a[i] - b[flipped]) ** 2;
  }
  return Math.min(normal, mirror);
}

async function features(blob: Blob) {
  if (
    !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(blob.type) ||
    blob.size > maxBytes ||
    !blob.size
  )
    throw new Error("Choose a JPG, PNG, WebP or AVIF under 8 MB.");
  const bitmap = await createImageBitmap(blob, {
    resizeHeight: side,
    resizeWidth: side,
    resizeQuality: "medium",
  });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(bitmap, 0, 0, side, side);
    return descriptor(ctx.getImageData(0, 0, side, side).data);
  } finally {
    bitmap.close();
  }
}

// Only existing provider thumbnails are requested. The selected photo and
// computed descriptors are discarded after ranking and never sent to an API.
export async function rankByImage(file: File, listings: Listing[], signal: AbortSignal) {
  const query = await features(file);
  const candidates = listings.slice(0, visualLimit);
  let next = 0;
  const scores = new Map<string, number>();
  async function scan() {
    while (next < candidates.length && !signal.aborted) {
      const item = candidates[next++];
      try {
        const url = new URL(item.imageUrl);
        if (url.protocol !== "https:" || url.hostname === "mock.closetsearch.dev") continue;
        const timeout = AbortSignal.timeout(4500);
        const response = await fetch(url, {
          signal: AbortSignal.any([signal, timeout]),
          mode: "cors",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
        });
        if (
          !response.ok ||
          !response.body ||
          Number(response.headers.get("content-length")) > maxBytes
        ) {
          await response.body?.cancel();
          continue;
        }
        const reader = response.body.getReader();
        const chunks: BlobPart[] = [];
        let size = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maxBytes) {
            await reader.cancel();
            break;
          }
          chunks.push(new Uint8Array(value));
        }
        if (size > maxBytes || signal.aborted) continue;
        const blob = new Blob(chunks, {
          type: response.headers.get("content-type")?.split(";")[0],
        });
        scores.set(item.id, distance(query, await features(blob)));
      } catch {
        // A missing photo or a marketplace CORS restriction affects only that row.
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, scan));
  return scores;
}
