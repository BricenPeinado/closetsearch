import type { Listing } from "@closetsearch/shared";

const side = 32;
const maxBytes = 8 * 1024 * 1024;
const scanBytes = 24 * 1024 * 1024;
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
export const visualLimit = 96;

export type PhotoOrder = {
  ids: string[];
  total: number;
  limited: boolean;
};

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
  if (!imageTypes.has(blob.type) || blob.size > maxBytes || !blob.size)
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

function thumbnailUrls(candidates: Listing[]) {
  const groups = new Map<string, string[]>();
  for (const item of candidates) {
    try {
      const url = new URL(item.imageUrl);
      if (url.protocol !== "https:" || url.hostname === "mock.closetsearch.dev") continue;
      url.hash = "";
      const ids = groups.get(url.href);
      if (ids) ids.push(item.id);
      else groups.set(url.href, [item.id]);
    } catch {
      // A malformed URL must not prevent matching the rest of the page.
    }
  }
  return [...groups];
}

// Only existing provider thumbnails are requested. The selected photo and
// computed descriptors are discarded after ranking and never sent to an API.
export async function rankByImage(file: File, listings: Listing[], signal: AbortSignal) {
  signal.throwIfAborted();
  const query = await features(file);
  signal.throwIfAborted();
  const candidates = listings.slice(0, visualLimit);
  const groups = thumbnailUrls(candidates);
  const deadline = AbortSignal.timeout(12_000);
  const exhausted = new AbortController();
  const stop = AbortSignal.any([signal, deadline, exhausted.signal]);
  let remaining = scanBytes;
  let limited = false;
  let next = 0;
  const scores = new Map<string, number>();
  async function scan() {
    while (next < groups.length && !stop.aborted) {
      if (!remaining) {
        limited = true;
        return;
      }
      const [url, ids] = groups[next++];
      const timeout = AbortSignal.timeout(4500);
      try {
        const request = AbortSignal.any([stop, timeout]);
        const response = await fetch(url, {
          signal: request,
          mode: "cors",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
        });
        const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
        const length = Number(response.headers.get("content-length"));
        if (!response.ok || !response.body || !type || !imageTypes.has(type) || length > maxBytes) {
          await response.body?.cancel();
          continue;
        }
        if (length > remaining) {
          limited = true;
          await response.body.cancel();
          continue;
        }
        const reader = response.body.getReader();
        const chunks: BlobPart[] = [];
        let size = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          // Count streamed bytes across workers, including failed images and
          // responses with no Content-Length. Never retain an over-budget chunk.
          if (value.byteLength > remaining) {
            exhausted.abort();
            await reader.cancel();
            return;
          }
          remaining -= value.byteLength;
          size += value.byteLength;
          if (size > maxBytes) {
            await reader.cancel();
            break;
          }
          chunks.push(new Uint8Array(value));
        }
        if (size > maxBytes || request.aborted) continue;
        const score = distance(query, await features(new Blob(chunks, { type })));
        for (const id of ids) scores.set(id, score);
      } catch {
        if (timeout.aborted) limited = true;
        // A missing photo or a marketplace CORS restriction affects only that row.
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, scan));
  signal.throwIfAborted();
  const ids = candidates
    .map((item) => item.id)
    .filter((id) => scores.has(id))
    .sort((a, b) => scores.get(a)! - scores.get(b)!);
  return { ids, total: candidates.length, limited: limited || stop.aborted };
}

export function applyPhotoOrder(listings: Listing[], order?: PhotoOrder) {
  if (!order?.ids.length) return listings;
  const positions = new Map(order.ids.map((id, index) => [id, index]));
  return [...listings].sort(
    (a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity),
  );
}
