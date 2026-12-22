import { afterEach, expect, it, vi } from "vitest";
import type { Listing, SearchResponse } from "@closetsearch/shared";
import {
  previousPhotoOrder,
  previousResults,
  rememberPhotoOrder,
  rememberResults,
} from "./search-history-cache";
import { applyPhotoOrder, distance, descriptor, rankByImage } from "./visual-search";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function sample(flip = false, red = false) {
  const pixel = new Uint8ClampedArray(32 * 32 * 4);
  for (let i = 0; i < 32 * 32; i++) {
    const light = i % 32 < 16 !== flip;
    pixel.set([red ? 255 : 0, light ? 245 : 25, 0, 255], i * 4);
  }
  return descriptor(pixel);
}
it("ranks the same composition ahead of a color change and tolerates horizontal flips", () => {
  expect(distance(sample(), sample())).toBe(0);
  expect(distance(sample(), sample(true))).toBeLessThan(distance(sample(), sample(false, true)));
  expect(() => descriptor(new Uint8ClampedArray(0))).toThrow();
});

// The same cut can appear off-center, mirrored, or on a very different
// studio backdrop. All pixels here are synthetic, with no catalog requests.
function garment(
  kind: "boot" | "shirt" | "pants",
  background: number,
  { size = 20, x = 6, y = 6, mirror = false, red = false } = {},
) {
  const data = new Uint8ClampedArray(32 * 32 * 4);
  for (let j = 0; j < 32; j++)
    for (let i = 0; i < 32; i++) {
      let u = (i - x + 0.5) / size;
      if (mirror) u = 1 - u;
      const v = (j - y + 0.5) / size;
      const shape =
        kind === "boot"
          ? u < 0.48 || v >= 0.7
          : kind === "shirt"
            ? v < 0.35 || (u > 0.24 && u < 0.76)
            : v < 0.35 || u < 0.38 || u > 0.62;
      const inside = u >= 0 && u < 1 && v >= 0 && v < 1 && shape;
      data.set(
        inside ? [red ? 220 : 24, 22, 30, 255] : [background, background, background, 255],
        (j * 32 + i) * 4,
      );
    }
  return descriptor(data);
}

it.each([
  ["boot", "shirt"],
  ["shirt", "pants"],
  ["pants", "boot"],
] as const)("recognizes reframed %s shapes over same-background %s shapes", (target, wrong) => {
  const query = garment(target, 246);
  const match = garment(target, 122, { size: 15, x: 14, y: 3, mirror: true });
  expect(distance(query, match)).toBeLessThan(distance(query, garment(wrong, 246)));
  expect(distance(query, match)).toBeLessThan(distance(query, garment(target, 246, { red: true })));
  expect(distance(query, match)).toBe(distance(match, query));
});

it("uses the full scene for split backgrounds and pieces clipped by the frame", () => {
  expect(sample().subject).toBeUndefined();
  expect(garment("boot", 246, { x: 0 }).subject).toBeUndefined();
  expect(garment("shirt", 30).subject).toBeUndefined();
  expect(garment("shirt", 246).subject).toBeDefined();
});

const listings = Array.from({ length: 10 }, (_, i) => ({
  id: String(i),
  imageUrl: "https://i.ebayimg.com/" + i + ".png",
})) as Listing[];

it("keeps the order on pagination and drops it on refresh or expiry", () => {
  const page = { listings: listings.slice(0, 3) } as SearchResponse;
  const more = { listings } as SearchResponse;
  const order = { ids: ["2", "1"], total: 3, limited: false };
  rememberResults("first", page);
  rememberPhotoOrder("first", order);
  rememberResults("second", page);
  expect(previousPhotoOrder("second")).toBeUndefined();
  rememberResults("first", more, { append: true });
  const ranked = applyPhotoOrder(listings, previousPhotoOrder("first"));
  expect(ranked).toEqual([listings[2], listings[1], listings[0], ...listings.slice(3)]);
  expect(previousResults("first")?.listings[0].id).toBe("0");
  rememberResults("first", page);
  expect(previousPhotoOrder("first")).toBeUndefined();
  rememberPhotoOrder("first", order);
  expect(previousResults("first", Date.now() + 300_000)).toBeUndefined();
  expect(previousPhotoOrder("first")).toBeUndefined();
});

function reference() {
  vi.stubGlobal("createImageBitmap", async () => ({ close() {} }));
  const context = {
    fillRect() {},
    drawImage() {},
    getImageData: () => ({ data: new Uint8ClampedArray(32 * 32 * 4) }),
  };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  return new File(["reference"], "local.png", { type: "image/png" });
}

it("counts failed streams without a Content-Length against the shared byte limit", async () => {
  const chunk = new Uint8Array(9 * 1024 * 1024);
  const fetch = vi.fn(() => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(chunk);
        controller.close();
      },
    });
    return new Response(stream, { headers: { "content-type": "image/png" } });
  });
  vi.stubGlobal("fetch", fetch);
  const result = await rankByImage(reference(), listings, new AbortController().signal);
  expect(result).toEqual({ ids: [], total: listings.length, limited: true });
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("returns completed matches on deadline and stops the remaining requests", async () => {
  const deadline = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    return ms === 12_000 ? deadline.signal : new AbortController().signal;
  });
  const fetch = vi.fn((url: string, { signal }: RequestInit) => {
    if (url === listings[0].imageUrl) {
      return new Response("matched", { headers: { "content-type": "image/png" } });
    }
    if (url === listings[4].imageUrl) deadline.abort();
    return new Promise<Response>((_, reject) => {
      signal?.throwIfAborted();
      signal?.addEventListener("abort", () => reject(signal?.reason));
    });
  });
  vi.stubGlobal("fetch", fetch);
  const result = await rankByImage(reference(), listings, new AbortController().signal);
  expect(result).toEqual({ ids: ["0"], total: listings.length, limited: true });
  expect(fetch).toHaveBeenCalledTimes(5);
});

it.each(["reference", "thumbnail"])(
  "bounds %s decoding and closes a late bitmap",
  async (stage) => {
    const file = reference();
    const deadline = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
      ms === 12000 ? deadline.signal : new AbortController().signal,
    );
    const close = vi.fn();
    let release: () => void = () => {};
    const held = new Promise<{ close: () => void }>((resolve) => {
      release = () => resolve({ close });
    });
    vi.stubGlobal("createImageBitmap", (blob: Blob) => {
      if ((blob === file) !== (stage === "reference")) return Promise.resolve({ close() {} });
      queueMicrotask(() => deadline.abort());
      return held;
    });
    const fetch = vi.fn(
      () => new Response("matched", { headers: { "content-type": "image/png" } }),
    );
    vi.stubGlobal("fetch", fetch);
    const result = rankByImage(file, listings.slice(0, 1), new AbortController().signal);
    // Give the decode and abort callbacks a full turn. The ranker must release
    // the UI before the underlying browser decode completes.
    const pending = Symbol();
    const early = await Promise.race([
      result,
      new Promise((resolve) => setTimeout(() => resolve(pending), 0)),
    ]);
    release();
    await result;
    expect(early).toEqual({ ids: [], total: 1, limited: true });
    expect(close).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(stage === "thumbnail" ? 1 : 0);
  },
);

it("does not start requests or return a ranking after the shopper cancels", async () => {
  const controller = new AbortController();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const pending = rankByImage(reference(), listings, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).not.toHaveBeenCalled();
});
