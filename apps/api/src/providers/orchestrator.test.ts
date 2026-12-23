import type {
  Provider,
  ProviderSearchFailure,
  ProviderSearchResponse,
} from "@closetsearch/providers";
import { resolveCanonicalBrand, type Listing, type SearchQuery } from "@closetsearch/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { renderMetrics, resetMetrics } from "../metrics.js";
import {
  resetProviderSearchCache,
  runProviderSearch,
  providerSearchUnavailable,
} from "./orchestrator.js";
import type { ProviderRuntime } from "./registry.js";
import { loadProviderRuntimeConfig } from "./runtime-config.js";

function createListing(id: string): Listing {
  return {
    id,
    providerId: "mock",
    providerListingId: id,
    source: {
      id: "mock",
      name: "Mock Closet",
    },
    sourceUrl: "https://example.com/" + id,
    title: "Listing " + id,
    brand: {
      id: "brand:test",
      slug: "test-brand",
      name: "Test Brand",
    },
    imageUrl: "https://example.com/image.jpg",
    price: {
      amount: 100,
      currency: "USD",
    },
    category: "jackets",
    size: "M",
    condition: "good",
    listingType: "buy_now",
    fetchedAt: "2026-06-13T12:00:00.000Z",
  };
}

function createRuntime(activeProviders: ProviderRuntime["activeProviders"]): ProviderRuntime {
  return {
    config: loadProviderRuntimeConfig({}),
    activeProviders,
    preflightFailures: [],
    statuses: [],
  };
}

describe("runProviderSearch", () => {
  beforeEach(() => {
    resetProviderSearchCache();
    resetMetrics();
  });

  it("captures provider failures without breaking the normalized response", async () => {
    const successProvider: Provider = {
      id: "mock",
      name: "Mock Closet",
      async search() {
        return {
          providerId: "mock",
          status: "success",
          listings: [createListing("mock:success-1")],
          pagination: {
            page: 1,
            pageSize: 24,
            hasMore: false,
            totalCount: 1,
          },
        };
      },
    };
    const failingProvider: Provider = {
      id: "throwing",
      name: "Throwing Provider",
      async search() {
        throw new Error("secret upstream URL and credential detail");
      },
    };

    const result = await runProviderSearch(
      { text: "jacket", pageSize: 24 },
      createRuntime([
        { mode: "mock", name: successProvider.name, provider: successProvider },
        { mode: "real", name: failingProvider.name, provider: failingProvider },
      ]),
    );

    expect(result.listings).toHaveLength(1);
    expect(result.pagination).toMatchObject({
      page: 1,
      pageSize: 24,
      hasMore: true,
    });
    expect(result.providers).toMatchObject([
      {
        providerId: "mock",
        providerName: "Mock Closet",
        status: "success",
        resultCount: 1,
      },
      {
        providerId: "throwing",
        providerName: "Throwing Provider",
        status: "failure",
        resultCount: 0,
      },
    ]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        providerId: "throwing",
        code: "unavailable",
        message: "Throwing Provider could not complete the request.",
      }),
    ]);
    expect(JSON.stringify(result)).not.toContain("secret upstream URL and credential detail");
    expect(renderMetrics()).toContain(
      'closetsearch_provider_requests_total{outcome="failure",provider="throwing"} 1',
    );
  });

  it("records provider rate-limit responses without exposing error details in labels", async () => {
    const provider: Provider = {
      id: "limited",
      name: "Rate Limited Provider",
      async search(): Promise<ProviderSearchResponse> {
        return {
          failure: {
            code: "rate_limited",
            message: "secret upstream detail",
            providerId: "limited",
            retryable: true,
          },
          providerId: "limited",
          status: "failure",
        };
      },
    };

    const result = await runProviderSearch(
      { text: "jacket", pageSize: 24 },
      createRuntime([{ mode: "real", name: provider.name, provider }]),
    );
    const metrics = renderMetrics();

    expect(result.failures).toEqual([
      expect.objectContaining({
        code: "rate_limited",
        providerId: "limited",
      }),
    ]);
    expect(metrics).toContain('closetsearch_provider_rate_limits_total{provider="limited"} 1');
    expect(metrics).not.toContain("secret upstream detail");
  });

  it("strips provider-specific raw fields before results reach the API response layer", async () => {
    const rawListing = {
      ...createListing("mock:raw-1"),
      rawPayload: {
        marketplaceId: "abc123",
      },
    } as Listing & { rawPayload: { marketplaceId: string } };

    const provider: Provider = {
      id: "mock",
      name: "Mock Closet",
      async search(): Promise<ProviderSearchResponse> {
        return {
          providerId: "mock",
          status: "success",
          listings: [rawListing],
          pagination: {
            page: 1,
            pageSize: 24,
            hasMore: false,
            totalCount: 1,
          },
        };
      },
    };

    const result = await runProviderSearch(
      { text: "jacket", pageSize: 24 },
      createRuntime([{ mode: "mock", name: provider.name, provider }]),
    );

    expect(result.listings[0]).toEqual(createListing("mock:raw-1"));
    expect("rawPayload" in (result.listings[0] as unknown as Record<string, unknown>)).toBe(false);
  });

  it("drops a listing whose normalized source identity does not match its provider runtime", async () => {
    const provider: Provider = {
      id: "ebay",
      name: "eBay",
      async search(): Promise<ProviderSearchResponse> {
        return {
          providerId: "ebay",
          status: "success",
          listings: [createListing("mock:cross-provider")],
          pagination: {
            page: 1,
            pageSize: 24,
            hasMore: false,
            totalCount: 1,
          },
        };
      },
    };

    const result = await runProviderSearch(
      { text: "jacket", pageSize: 24 },
      createRuntime([{ mode: "real", name: provider.name, provider }]),
    );

    expect(result.listings).toEqual([]);
    expect(result.providers).toEqual([
      expect.objectContaining({
        degraded: true,
        providerId: "ebay",
        resultCount: 0,
        warnings: ["Dropped 1 malformed provider listings."],
      }),
    ]);
  });

  it.each(["ebay", "grailed"])("checks designer evidence after %s text search", async (id) => {
    const host = id === "ebay" ? "www.ebay.com" : "www.grailed.com";
    const queries: SearchQuery[] = [];
    function offer(key: string, title: string, brand?: string) {
      return {
        ...createListing(id + ":" + key),
        providerId: id,
        source: { id, name: id },
        sourceUrl: "https://" + host + "/items/" + key,
        imageUrl: "https://" + host + "/images/" + key + ".jpg",
        title,
        brand: resolveCanonicalBrand(brand),
      };
    }
    const provider: Provider = {
      id,
      name: id,
      capabilities: { supportsSearch: true, supportsBrandFilter: false },
      async search({ query, pagination }) {
        queries.push(query);
        const page = pagination?.page ?? 1;
        const pages = [
          [
            offer("wrong", "Rick Owens Tractor boots", "Gucci"),
            offer("style", "Rick Owens style Tractor boots"),
          ],
          [offer("title", "Rick Owens Tractor boots"), offer("line", "Rick Owens DRKSHDW boots")],
          [offer("label", "Tractor boots", "Rick Owens")],
        ];
        if (query.text === "Rick Owens Tractor boots") {
          pages[0] = [
            offer("other", "Rick Owens Kiss boots", "Rick Owens"),
            offer("partial", "Rick Owens Tractorish boots", "Rick Owens"),
          ];
          pages[1][1] = offer("category", "Tractor jacket", "Rick Owens");
          pages[2][0] = offer("label", "High Tractor boot EU 42", "Rick Owens");
        }
        return {
          providerId: id,
          status: "success",
          listings: pages[page - 1],
          pagination: { page, pageSize: 2, totalCount: 5, hasMore: page < 3 },
        };
      },
    };
    const runtime = createRuntime([{ mode: "real", name: id, provider }]);
    const query = { text: "boots", brandSlugs: ["Rick Owens", "rick-owens"], pageSize: 2 };
    const first = await runProviderSearch(query, runtime);
    expect(first.listings.map((item) => item.id)).toEqual([id + ":title"]);
    expect(first.listings[0].brand.slug).toBe("unknown-brand");
    expect(first.providers[0].resultCount).toBe(1);
    expect(first.pagination.totalCount).toBeUndefined();
    expect(first.pagination.nextCursor).toBeDefined();
    const second = await runProviderSearch(
      { ...query, cursor: first.pagination.nextCursor },
      runtime,
    );
    expect(second.listings.map((item) => item.id)).toEqual([id + ":label"]);
    expect(second.pagination.hasMore).toBe(false);
    expect(queries.map((q) => q.text)).toEqual(Array(3).fill("Rick Owens boots"));
    expect(queries.every((q) => !q.brandSlugs)).toBe(true);

    // Local filtering must leave the underlying text-search cache intact.
    const plain = await runProviderSearch({ text: "Rick Owens boots", pageSize: 2 }, runtime);
    expect(plain.listings).toHaveLength(2);
    expect(queries).toHaveLength(3);
    const byName = await runProviderSearch(
      { text: "Rick Owens boots", brandSlugs: ["rick-owens"], pageSize: 2 },
      runtime,
    );
    expect(byName.listings).toEqual(first.listings);
    expect(queries).toHaveLength(3);
    for (const brandSlugs of [["unknown-label"], ["prada", "gucci"]]) {
      const result = await runProviderSearch({ text: "boots", brandSlugs }, runtime);
      expect(result.failures[0].code).toBe("unsupported_capability");
    }
    expect(queries).toHaveLength(3);
    await runProviderSearch({ text: "", brandSlugs: ["MMM"] }, runtime);
    expect(queries.at(-1)?.text).toBe("Maison Margiela");

    const exact = await runProviderSearch({ text: "rick-owens", pageSize: 2 }, runtime);
    expect(exact.listings.map((item) => item.id)).toEqual([id + ":title"]);
    expect(queries.at(-1)).toMatchObject({ text: "Rick Owens" });
    expect(queries.at(-1)?.brandSlugs).toBeUndefined();
    const next = await runProviderSearch(
      { text: "Rick Owens", cursor: exact.pagination.nextCursor },
      runtime,
    );
    expect(next.listings.map((item) => item.id)).toEqual([id + ":label"]);
    expect(next.pagination.hasMore).toBe(false);

    const model = { text: "Rick Owens Tractor boots", pageSize: 2 };
    const matches = await runProviderSearch(model, runtime);
    expect(matches.listings.map((item) => item.id)).toEqual([id + ":title"]);
    expect(matches.listings[0].brand.slug).toBe("unknown-brand");
    expect(matches.pagination.totalCount).toBeUndefined();
    const more = await runProviderSearch(
      { ...model, cursor: matches.pagination.nextCursor },
      runtime,
    );
    expect(more.listings.map((item) => item.id)).toEqual([id + ":label"]);
    expect(more.pagination.hasMore).toBe(false);
    expect(queries.slice(-3)).toEqual(Array(3).fill({ text: model.text }));
    const filtered = await runProviderSearch(
      { text: "Tractor boots", brandSlugs: ["rick-owens"], pageSize: 2 },
      runtime,
    );
    expect(filtered.listings).toEqual(matches.listings);
  });

  it("checks model generations and variants in original and translated titles", async () => {
    const provider: Provider = {
      id: "mock",
      name: "Mock Closet",
      capabilities: { supportsBrandFilter: true, supportsSearch: true },
      async search() {
        const listings = [
          { title: "Track sneakers EU 2" },
          { title: "Track 20 sneakers" },
          { title: "Track 2 low sneakers" },
          { title: "スニーカー", translatedTitle: "Track 2 High sneaker" },
          { title: "Track 2 High sneakers", translatedTitle: "Sneakers" },
          { title: "Track 2", translatedTitle: "Track sneakers" },
          { title: "Sneakers", originalTitle: "Track 2 High sneakers" },
        ].map((entry, index) => ({
          ...createListing("mock:" + index),
          ...entry,
          brand: resolveCanonicalBrand("Balenciaga"),
        }));
        return {
          providerId: "mock",
          status: "success",
          listings,
          pagination: { page: 1, pageSize: 24, totalCount: listings.length, hasMore: false },
        };
      },
    };
    const runtime = createRuntime([{ mode: "mock", name: provider.name, provider }]);
    async function search(text: string) {
      const result = await runProviderSearch({ text }, runtime);
      return result.listings.map((item) => item.id).sort();
    }
    expect(await search("Balenciaga Track 2 sneakers")).toEqual([
      "mock:2",
      "mock:3",
      "mock:4",
      "mock:6",
    ]);
    const high = await search("Balenciaga Track 2 High sneakers");
    expect(high).toEqual(["mock:3", "mock:4", "mock:6"]);
    expect(await search("Balenciaga Track 2 low sneakers")).toEqual(["mock:2"]);
    expect(await search("Balenciaga Track 3 sneakers")).toEqual([]);
    expect(await search("Balenciaga sneakers")).toHaveLength(7);
  });

  it("checks native designer results and preserves explicit filters and item queries", async () => {
    const queries: SearchQuery[] = [];
    const provider: Provider = {
      id: "mock",
      name: "Mock Closet",
      capabilities: { supportsBrandFilter: true, supportsSearch: true },
      async search({ query }) {
        queries.push(query);
        const listings = [
          {
            ...createListing("mock:1"),
            title: "Homme Plus jacket",
            brand: resolveCanonicalBrand("CDG"),
          },
          {
            ...createListing("mock:2"),
            title: "CDG Homme Plus jacket",
            brand: resolveCanonicalBrand("Gucci"),
          },
        ];
        return {
          providerId: "mock",
          status: "success",
          listings,
          pagination: { page: 1, pageSize: 24, totalCount: 2, hasMore: false },
        };
      },
    };
    const runtime = createRuntime([{ mode: "mock", name: provider.name, provider }]);
    for (const text of ["CDG", "comme des garcons", "コムデギャルソン"]) {
      const result = await runProviderSearch({ text, sizes: ["M"] }, runtime);
      expect(result.listings.map((item) => item.id)).toEqual(["mock:1"]);
      expect(result.pagination.totalCount).toBeUndefined();
    }
    expect(queries).toEqual([{ text: "", brandSlugs: ["comme-des-garcons"], sizes: ["M"] }]);
    await runProviderSearch({ text: "CDG jacket" }, runtime);
    await runProviderSearch({ text: "CDG", brandSlugs: ["gucci"] }, runtime);
    expect(queries.slice(1)).toEqual([
      { text: "CDG jacket" },
      { text: "CDG", brandSlugs: ["gucci"] },
    ]);

    const text = "CDG Homme Plus jacket";
    const scoped = await runProviderSearch({ text }, runtime);
    expect(scoped.listings.map((item) => item.id)).toEqual(["mock:1"]);
    expect(queries.at(-1)).toEqual({ text });
    const explicit = await runProviderSearch({ text, brandSlugs: ["gucci"] }, runtime);
    expect(explicit.listings.map((item) => item.id)).toEqual(["mock:2"]);
    for (const term of ["CDG x Gucci jacket", "IM pleats jacket", "Homme Plus jacket"]) {
      const broad = await runProviderSearch({ text: term }, runtime);
      expect(broad.listings).toHaveLength(2);
      expect(broad.pagination.totalCount).toBe(2);
    }
  });

  it("returns a failure summary when a provider cannot support the requested query capability", async () => {
    const provider: Provider = {
      id: "limited",
      name: "Limited Provider",
      capabilities: {
        supportsPriceRange: false,
      },
      async search(): Promise<ProviderSearchFailure> {
        throw new Error("This provider should not be called for unsupported queries.");
      },
    };

    const result = await runProviderSearch(
      {
        text: "jacket",
        pageSize: 24,
        price: {
          min: 100,
          currency: "USD",
        },
      } satisfies SearchQuery,
      createRuntime([{ mode: "real", name: provider.name, provider }]),
    );

    expect(result.listings).toEqual([]);
    expect(result.providers).toEqual([
      {
        providerId: "limited",
        providerName: "Limited Provider",
        status: "failure",
        resultCount: 0,
      },
    ]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        providerId: "limited",
        code: "unsupported_capability",
      }),
    ]);
  });

  it("dedupes repeated provider batches across cursor pages and reuses the cached provider page", async () => {
    let searchCalls = 0;
    const provider: Provider = {
      id: "mock",
      name: "Cached Provider",
      async search() {
        searchCalls += 1;

        return {
          providerId: "mock",
          status: "success",
          listings: [createListing("mock:cached-1"), createListing("mock:cached-2")],
          pagination: {
            page: 1,
            pageSize: 2,
            hasMore: false,
            totalCount: 2,
          },
        };
      },
    };
    const runtime = createRuntime([{ mode: "real", name: provider.name, provider }]);

    const firstPage = await runProviderSearch({ text: "jacket", pageSize: 1 }, runtime);
    const secondPage = await runProviderSearch(
      {
        text: "jacket",
        cursor: firstPage.pagination.nextCursor,
        pageSize: 1,
      },
      runtime,
    );

    expect(firstPage.listings.map((listing) => listing.id)).toEqual(["mock:cached-1"]);
    expect(secondPage.listings.map((listing) => listing.id)).toEqual(["mock:cached-2"]);
    expect(searchCalls).toBe(1);
    expect(secondPage.pagination.hasMore).toBe(false);
    expect(renderMetrics()).toContain(
      'closetsearch_provider_cache_total{provider="mock",status="miss"} 1',
    );
    expect(renderMetrics()).toContain(
      'closetsearch_provider_cache_total{provider="mock",status="fresh"} 1',
    );
  });

  it("verifies mixed availability and listing types before paging even if a provider ignores filters", async () => {
    const seen: number[] = [];
    const provider: Provider = {
      id: "mock",
      name: "Test",
      async search({ pagination }) {
        const page = pagination?.page ?? 1;
        seen.push(page);
        const active: Listing = { ...createListing("available"), market: { status: "active" } };
        const sold: Listing = { ...createListing("closed"), market: { status: "sold" } };
        const unavailable: Listing = {
          ...createListing("gone"),
          market: { status: "active" },
          lifecycle: { observedAt: active.fetchedAt, status: "removed" },
        };
        const auction: Listing = {
          ...createListing("bid"),
          market: { status: "active" },
          listingType: "auction",
          auction: { bidCount: 1 },
        };
        return {
          providerId: "mock",
          status: "success",
          listings: page === 1 ? [sold, unavailable, auction, createListing("unknown")] : [active],
          pagination: { page, pageSize: 4, hasMore: page === 1, totalCount: 5 },
        };
      },
    };
    const runtime = createRuntime([{ mode: "mock", name: provider.name, provider }]);
    const available = await runProviderSearch(
      { text: "boots", marketScope: "active", listingTypes: ["buy_now"] },
      runtime,
    );
    expect(seen).toEqual([1, 2]);
    expect(available.listings.map((item) => item.id)).toEqual(["available"]);
    expect(available.pagination.totalCount).toBeUndefined();
    const closed = await runProviderSearch({ text: "boots", marketScope: "sold" }, runtime);
    expect(closed.listings.map((item) => item.id)).toEqual(["closed"]);
    const bids = await runProviderSearch(
      { text: "boots", marketScope: "active", listingTypes: ["auction"] },
      runtime,
    );
    expect(bids.listings.map((item) => item.id)).toEqual(["bid"]);
  });

  it("uses sourced USD amounts before selecting a page and preserves original prices", async () => {
    const jpy = { amount: 20000, currency: "JPY", amountMinor: 20000, fractionDigits: 0 };
    const japanese: Listing = {
      ...createListing("mock:jpy"),
      price: jpy,
      pricing: {
        original: jpy,
        display: {
          amount: 130,
          amountMinor: 13000,
          currency: "USD",
          fractionDigits: 2,
          sourceCurrency: "JPY",
          sourceAmountMinor: 20000,
          exchangeRate: "0.0065",
          exchangeRateSource: "fixture",
          exchangeRateTimestamp: "2026-12-20T00:00:00Z",
        },
      },
    };
    const provider: Provider = {
      id: "mock",
      name: "Mock Closet",
      async search() {
        return {
          providerId: "mock",
          status: "success",
          listings: [japanese, createListing("mock:usd")],
          pagination: { page: 1, pageSize: 2, hasMore: false },
        };
      },
    };
    const runtime = createRuntime([{ mode: "mock", name: provider.name, provider }]);
    const query: SearchQuery = { text: "boots", sort: "price_asc", pageSize: 1 };
    const first = await runProviderSearch(query, runtime);
    expect(first.listings.map((item) => item.id)).toEqual(["mock:usd"]);
    expect(first.pagination.nextCursor).toBeDefined();
    const second = await runProviderSearch(
      { ...query, cursor: first.pagination.nextCursor },
      runtime,
    );
    expect(second.listings[0].price).toEqual(jpy);
    const reverse = await runProviderSearch({ ...query, sort: "price_desc" }, runtime);
    expect(reverse.listings[0].id).toBe("mock:jpy");
  });

  it("bounds long search URLs while remembering a partly consumed marketplace page", async () => {
    const stream: Provider = {
      id: "mock",
      name: "Mock Closet",
      async search({ pagination }) {
        const page = pagination?.page ?? 1;
        return {
          providerId: "mock",
          status: "success",
          listings: Array.from({ length: page === 1 ? 23 : 24 }, (_, index) =>
            createListing("mock:" + page + "-" + index),
          ),
          pagination: { page, pageSize: 24, hasMore: page < 50, nextPage: page + 1 },
        };
      },
    };
    const small: Provider = {
      id: "ebay",
      name: "eBay",
      async search() {
        return {
          providerId: "ebay",
          status: "success",
          listings: [10, 999].map((amount) => ({
            ...createListing("ebay:" + amount),
            providerId: "ebay",
            source: { id: "ebay", name: "eBay" },
            sourceUrl: "https://www.ebay.com/itm/" + amount,
            imageUrl: "https://i.ebayimg.com/image/" + amount + ".jpg",
            price: { amount, currency: "USD" },
          })),
          pagination: { page: 1, pageSize: 24, hasMore: false },
        };
      },
    };
    const runtime = createRuntime([
      { mode: "mock", name: stream.name, provider: stream },
      { mode: "real", name: small.name, provider: small },
    ]);
    const ids: string[] = [];
    let cursor: string | undefined;
    for (let page = 1; page <= 51; page++) {
      const response = await runProviderSearch(
        { text: "boots", sort: "price_asc", pageSize: 24, cursor },
        runtime,
      );
      expect(response.pagination.page).toBe(page);
      ids.push(...response.listings.map((item) => item.id));
      cursor = response.pagination.nextCursor;
      expect(cursor?.length ?? 0).toBeLessThan(3600);
      if (!cursor) break;
    }
    expect(cursor).toBeUndefined();
    expect(ids).toHaveLength(1201);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.at(0)).toBe("ebay:10");
    expect(ids.at(-1)).toBe("ebay:999");
  });

  it("resumes beyond a full batch of filtered pages even with a second source offline", async () => {
    const requested: number[] = [];
    const source: Provider = {
      id: "mock",
      name: "Mock Closet",
      capabilities: { supportsBrandFilter: true, supportsSearch: true },
      async search({ pagination }) {
        const page = pagination?.page ?? 1;
        requested.push(page);
        return {
          providerId: "mock",
          status: "success",
          listings: [
            {
              ...createListing("mock:" + page),
              brand: resolveCanonicalBrand(page === 9 ? "Issey Miyake" : "Helmut Lang"),
            },
          ],
          pagination: { page, pageSize: 1, hasMore: page < 9 },
        };
      },
    };
    const offline: Provider = {
      id: "offline",
      name: "Offline",
      async search() {
        throw new Error("Unavailable");
      },
    };
    const runtime = createRuntime([
      { mode: "mock", name: source.name, provider: source },
      { mode: "real", name: offline.name, provider: offline },
    ]);
    const first = await runProviderSearch({ text: "IM" }, runtime);
    expect(first.listings).toEqual([]);
    expect(requested).toHaveLength(8);
    expect(providerSearchUnavailable(first)).toBe(false);
    expect(first.pagination.nextCursor).toBeDefined();
    const next = await runProviderSearch(
      { text: "IM", cursor: first.pagination.nextCursor },
      runtime,
    );
    expect(next.listings.map((item) => item.id)).toEqual(["mock:9"]);
    expect(requested).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("stops a looping native cursor and marks the source as degraded", async () => {
    const source: Provider = {
      id: "mock",
      name: "Mock Closet",
      async search({ pagination }) {
        return {
          providerId: "mock",
          status: "success",
          listings: [],
          pagination: {
            pageSize: 12,
            hasMore: true,
            nextCursor: pagination?.cursor === "a" ? "b" : "a",
          },
        };
      },
    };
    const result = await runProviderSearch(
      { text: "coat" },
      createRuntime([{ mode: "mock", name: source.name, provider: source }]),
    );
    expect(result.pagination.hasMore).toBe(false);
    expect(result.providers[0].degraded).toBe(true);
  });

  it("stops auto-loading when only the unavailable source has pages left", async () => {
    const good: Provider = {
      id: "mock",
      name: "Mock Closet",
      async search() {
        return { providerId: "mock", status: "success", listings: [createListing("mock:last")] };
      },
    };
    const bad: Provider = {
      id: "offline",
      name: "Unavailable",
      async search() {
        throw new Error("Unavailable");
      },
    };
    const runtime = createRuntime([
      { mode: "mock", name: good.name, provider: good },
      { mode: "real", name: bad.name, provider: bad },
    ]);
    const first = await runProviderSearch({ text: "boots" }, runtime);
    expect(providerSearchUnavailable(first)).toBe(false);
    expect(first.pagination.nextCursor).toBeDefined();
    const second = await runProviderSearch(
      { text: "boots", cursor: first.pagination.nextCursor },
      runtime,
    );
    expect(providerSearchUnavailable(second)).toBe(true);
  });

  it("does not crash when a provider omits pagination metadata", async () => {
    const provider: Provider = {
      id: "mock",
      name: "Missing Pagination",
      async search() {
        return {
          providerId: "mock",
          status: "success",
          listings: [createListing("mock:missing-pagination-1")],
        };
      },
    };

    const result = await runProviderSearch(
      { text: "jacket", pageSize: 1 },
      createRuntime([{ mode: "real", name: provider.name, provider }]),
    );

    expect(result.listings).toHaveLength(1);
    expect(result.pagination).toMatchObject({
      page: 1,
      pageSize: 1,
      hasMore: false,
    });
  });

  it("ignores malformed provider listings instead of crashing the whole page", async () => {
    const provider: Provider = {
      id: "mock",
      name: "Malformed Provider",
      async search() {
        return {
          providerId: "mock",
          status: "success",
          listings: [
            createListing("mock:malformed-good-1"),
            {
              ...createListing("mock:malformed-bad-1"),
              source: {
                id: "mock",
              },
            } as unknown as Listing,
          ],
          pagination: {
            page: 1,
            pageSize: 24,
            hasMore: false,
            totalCount: 2,
          },
        };
      },
    };

    const result = await runProviderSearch(
      { text: "jacket", pageSize: 24 },
      createRuntime([{ mode: "real", name: provider.name, provider }]),
    );

    expect(result.listings).toEqual([createListing("mock:malformed-good-1")]);
    expect(result.providers).toMatchObject([
      {
        degraded: true,
        providerId: "mock",
        providerName: "Malformed Provider",
        status: "success",
        resultCount: 1,
        warnings: ["Dropped 1 malformed provider listings."],
      },
    ]);
    expect(result.pagination.totalCount).toBeUndefined();
  });
});
