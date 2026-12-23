import { describe, expect, it } from "vitest";
import type { PriceSnapshot } from "@closetsearch/shared";
import { findDeals } from "./dealService.js";

const now = Date.parse("2026-12-22T13:00:00Z");
function row(n: number, overrides: Partial<PriceSnapshot> = {}): PriceSnapshot {
  const id = String(n);
  return {
    id,
    source: "ebay",
    sourceListingId: id,
    listingId: "ebay:" + id,
    observationSequence: 1,
    brand: "Balenciaga",
    title: "Balenciaga Alaska Snow Boots Black EU 42",
    size: "42",
    condition: "good",
    listingType: "buy_now",
    priceAmount: n,
    normalizedPriceAmount: n,
    priceCurrency: "USD",
    normalizedPriceCurrency: "USD",
    sourceUrl: "https://example.com/" + id,
    marketStatus: "active",
    lastSeenAt: new Date(now).toISOString(),
    observedAt: new Date(now).toISOString(),
    ...overrides,
  };
}
const prices = [400, 450, 500, 550];
describe("free deal discovery", () => {
  it("includes exactly 15 percent below the median, but never rounds a smaller discount up", () => {
    const sales = [195, 200.1, 202.3, 230].map((price) => row(price, { marketStatus: "sold" }));
    const deals = findDeals([row(171.02), row(171.03), ...sales], now);
    expect(deals).toMatchObject([
      {
        currentPrice: 171.02,
        observedMedianPrice: 201.2,
        label: "15% below sold median",
      },
    ]);
  });
  it("preserves half-minor-unit medians and rejects fractional yen", () => {
    const yen = (price: number, marketStatus: "active" | "sold") =>
      row(price, { marketStatus, normalizedPriceCurrency: "JPY", priceCurrency: "JPY" });
    const sales = [18000, 20000, 20001, 22000].map((p) => yen(p, "sold"));
    const deals = findDeals(
      [yen(17000, "active"), yen(17001, "active"), yen(16999.5, "active"), ...sales],
      now,
    );
    expect(deals).toMatchObject([
      { currentPrice: 17000, observedMedianPrice: 20000.5, label: "15% below sold median" },
    ]);
  });

  it("ranks with a leave-one-out median and excludes the offer itself", () => {
    const input = [row(200), ...prices.map((p) => row(p))];
    expect(findDeals(input, now)[0]).toMatchObject({
      listingId: "ebay:200",
      basis: "observed_asking",
      observedMedianPrice: 475,
      comparableCount: 4,
    });
    expect(findDeals([row(200), row(450), row(450), row(500), row(550)], now)).toEqual([]);
  });
  it("prefers sold evidence and suppresses weak samples instead of mixing asks and sales", () => {
    const sold = prices.map((p) => row(p, { marketStatus: "sold" }));
    const active = [200, 600, 650, 700, 750].map((n) => row(n));
    expect(findDeals([...active, ...sold], now)[0]).toMatchObject({
      basis: "confirmed_sold",
      observedMedianPrice: 475,
    });
    expect(findDeals([...active, ...sold.slice(0, 3)], now)).toEqual([]);
  });
  it("shows only the other asks used for the range and median, excluding each candidate", () => {
    const rows = [400, 200, 550, 450, 500].map((price) => row(price));
    const deals = findDeals(rows, now);
    expect(deals.map((deal) => deal.evidence?.map((peer) => peer.price))).toEqual([
      [400, 450, 500, 550],
      [200, 450, 500, 550],
    ]);
    for (const deal of deals) {
      expect(deal.evidence?.map((peer) => peer.position)).toEqual([
        "low",
        "middle",
        "middle",
        "high",
      ]);
      expect(deal.evidence?.some((peer) => peer.listingId === deal.listingId)).toBe(false);
      expect(deal.evidence?.[0]).not.toHaveProperty("sourceUrl");
    }
  });

  it("shows the middle sale once for odd samples and identifies actual observation times", () => {
    const day = 86_400_000;
    const sales = [560, 600, 500, 490, 700, 410, 480].map((price) =>
      row(price, { marketStatus: "sold", observedAt: new Date(now - day).toISOString() }),
    );
    const [deal] = findDeals([row(200), row(900), ...sales], now);
    expect(deal.comparableCount).toBe(7);
    expect(deal.observedMedianPrice).toBe(500);
    expect(deal.evidence).toMatchObject([
      { position: "low", price: 410 },
      {
        position: "middle",
        price: 500,
        listingId: "ebay:500",
        observedAt: new Date(now - day).toISOString(),
      },
      { position: "high", price: 700 },
    ]);
  });
  it("requires matching variant evidence before counting a price toward the median", () => {
    const title = "Balenciaga Alaska Snow Boots";
    const candidate = row(200, { title, color: "Black", material: "leather" });
    const peers = prices.map((price) => row(price, { title: title + " Black Leather" }));
    // The $400 offer is also at least 15% below its four peers' $475 median.
    expect(findDeals([candidate, ...peers], now).map((deal) => deal.listingId)).toEqual([
      "ebay:200",
      "ebay:400",
    ]);
    for (const variant of [{ color: "White" }, { material: "Suede" }, { material: undefined }]) {
      expect(findDeals([{ ...candidate, ...variant }, ...peers], now)).toEqual([]);
    }
  });

  it("requires enough sales of the same fastening before reporting a discount", () => {
    const target = row(200, { title: "Alaska lace-up boots" });
    const sales = prices.map((price) =>
      row(price, { title: "Alaska Lace Up Boots", marketStatus: "sold" }),
    );
    expect(findDeals([target, ...sales], now)).toMatchObject([
      { listingId: "ebay:200", basis: "confirmed_sold", comparableCount: 4 },
    ]);
    for (const title of ["Alaska Zip Boots", "Alaska Boots"]) {
      const mixed = [...sales.slice(0, 3), { ...sales[3], title }];
      expect(findDeals([target, ...mixed], now)).toEqual([]);
    }
  });

  it("keeps title-only sizes and incompatible sizing systems out of a sale median", () => {
    const title = "Balenciaga Alaska Boots";
    const target = row(200, { title: title + " EU 42", size: undefined });
    const peers = prices.map((p) =>
      row(p, {
        marketStatus: "sold",
        title: title + " EU42",
        size: undefined,
      }),
    );
    for (const variant of ["EU 41", "US 42", "Size 42", "EU 42 US 9", ""]) {
      const mixed = [...peers.slice(0, 3), { ...peers[3], title: title + " " + variant }];
      expect(findDeals([target, ...mixed], now)).toEqual([]);
    }
    expect(findDeals([{ ...target, size: "44" }, ...peers], now)).toEqual([]);
    const corrected = { ...peers[3], size: "42 EU", title };
    expect(findDeals([target, ...peers.slice(0, 3), corrected], now)).toMatchObject([
      {
        comparableCount: 4,
        basis: "confirmed_sold",
        observedMedianPrice: 475,
        comparisonScope: "Model, condition, size EU 42",
      },
    ]);
  });

  it("rejects other models, mismatched sizes, conditions, currencies, stale offers, auctions and mock inventory", () => {
    const inputs: Partial<PriceSnapshot>[] = [
      { title: "Balenciaga Alaska High Boots" },
      { title: "Balenciaga Tractor Boots" },
      { condition: "fair" },
      { size: "44" },
      { normalizedPriceCurrency: "JPY" },
      { lastSeenAt: "2025-10-01" },
      { listingType: "auction" },
      { source: "mock" },
    ];
    for (const other of inputs)
      expect(findDeals([row(200, other), ...prices.map((p) => row(p))], now)).toEqual([]);
  });
});
