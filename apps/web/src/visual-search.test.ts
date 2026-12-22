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

it("does not start requests or return a ranking after the shopper cancels", async () => {
  const controller = new AbortController();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const pending = rankByImage(reference(), listings, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).not.toHaveBeenCalled();
});
