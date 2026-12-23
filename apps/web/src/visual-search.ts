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

// For a piece photographed against a plain backdrop, compare a second
// grid centered on the piece. Skip this step for busy or ambiguous scenes.
function subjectGrid(rgba: Uint8ClampedArray) {
  const rim: number[] = [];
  for (let i = 0; i < side; i++) {
    rim.push(i, (side - 1) * side + i);
    if (i > 0 && i < side - 1) rim.push(i * side, i * side + side - 1);
  }
  const background = [0, 1, 2].map(
    (channel) => rim.map((i) => rgba[4 * i + channel]).sort((a, b) => a - b)[rim.length / 2],
  );
  const contrast = (i: number) =>
    Math.max(
      Math.abs(rgba[4 * i] - background[0]),
      Math.abs(rgba[4 * i + 1] - background[1]),
      Math.abs(rgba[4 * i + 2] - background[2]),
    );
  if (rim.filter((i) => contrast(i) > 24).length > rim.length / 10) return;

  const mask = new Uint8Array(side * side);
  const columns = new Uint8Array(side);
  const rows = new Uint8Array(side);
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (contrast(i) < 44) continue;
    mask[i] = 1;
    columns[i % side]++;
    rows[Math.floor(i / side)]++;
    count++;
  }
  if (count < mask.length / 16 || count > mask.length * 0.8) return;

  // Ignore isolated specks outside the item, but do not infer a silhouette
  // when the subject is clipped by the image boundary.
  function bounds(histogram: Uint8Array) {
    const trim = Math.max(1, Math.floor(count * 0.01));
    let lo = 0,
      hi = side - 1,
      left = trim,
      right = trim;
    while (histogram[lo] <= left) left -= histogram[lo++];
    while (histogram[hi] <= right) right -= histogram[hi--];
    if (lo === 0 || hi === side - 1 || hi - lo < 5) return;
    return { start: lo, length: hi - lo + 1 };
  }
  const x = bounds(columns),
    y = bounds(rows);
  if (!x || !y) return;
  const grid = new Float32Array(8 * 8 * 4);
  for (let j = 0; j < side; j++) {
    const row = y.start + Math.floor(((j + 0.5) * y.length) / side);
    for (let i = 0; i < side; i++) {
      const col = x.start + Math.floor(((i + 0.5) * x.length) / side);
      const source = row * side + col;
      if (!mask[source]) continue;
      const cell = (Math.floor(j / 4) * 8 + Math.floor(i / 4)) * 4;
      for (let k = 0; k < 3; k++) grid[cell + k] += rgba[source * 4 + k] / 16;
      grid[cell + 3] += 255 / 16; // Coverage distinguishes black fabric from background.
    }
  }
  return grid;
}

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
  return { scene: features, subject: subjectGrid(rgba) };
}
function gridDistance(a: Float32Array, b: Float32Array) {
  let normal = 0,
    mirror = 0;
  for (let i = 0; i < a.length; i++) {
    const flipped = (i & ~31) + 28 - (i & 28) + (i & 3);
    normal += (a[i] - b[i]) ** 2;
    mirror += (a[i] - b[flipped]) ** 2;
  }
  return Math.min(normal, mirror);
}

type Descriptor = ReturnType<typeof descriptor>;
export function distance(a: Descriptor, b: Descriptor) {
  const scene = gridDistance(a.scene, b.scene);
  if (!a.subject || !b.subject) return scene;
  // Keep full-frame evidence for near ties and preserve exact matches.
  const subject = gridDistance(a.subject, b.subject);
  return Math.min(scene, subject + 0.05 * scene);
}

// Browsers cannot cancel createImageBitmap. Stop waiting at the deadline
// and release the bitmap immediately if it finishes after cancellation.
function decode(blob: Blob, signal: AbortSignal) {
  signal.throwIfAborted();
  const decoding = createImageBitmap(blob, {
    resizeHeight: side,
    resizeWidth: side,
    resizeQuality: "medium",
  });
  return new Promise<ImageBitmap>((resolve, reject) => {
    const cancel = () => reject(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
    decoding.then(
      (bitmap) => {
        signal.removeEventListener("abort", cancel);
        if (signal.aborted) bitmap.close();
        else resolve(bitmap);
      },
      (error) => {
        signal.removeEventListener("abort", cancel);
        reject(error);
      },
    );
  });
}

async function features(blob: Blob, signal: AbortSignal) {
  if (!imageTypes.has(blob.type) || blob.size > maxBytes || !blob.size)
    throw new Error("Choose a JPG, PNG, WebP or AVIF under 8 MB.");
  const bitmap = await decode(blob, signal);
  try {
    signal.throwIfAborted();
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
  const candidates = listings.slice(0, visualLimit);
  const deadline = AbortSignal.timeout(12_000);
  const exhausted = new AbortController();
  const stop = AbortSignal.any([signal, deadline, exhausted.signal]);
  let query: Descriptor;
  try {
    query = await features(file, stop);
  } catch (error) {
    signal.throwIfAborted();
    if (deadline.aborted) return { ids: [], total: candidates.length, limited: true };
    throw error;
  }
  signal.throwIfAborted();
  const groups = thumbnailUrls(candidates);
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
        const thumbnail = await features(new Blob(chunks, { type }), request);
        request.throwIfAborted();
        const score = distance(query, thumbnail);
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
