import { it, expect } from "vitest";
import { pieceIdentity, pieceOffers, usdCents } from "./piece.js";
import { resolveCanonicalBrand } from "./brand-registry.js";
import { readTaggedSize } from "./tagged-size.js";
import type { Listing } from "./listing.js";
function listing(id: string, price: number, overrides: Partial<Listing> = {}): Listing {
  return {
    id,
    providerId: "ebay",
    providerListingId: id,
    source: { id: "ebay", name: "eBay" },
    sourceUrl: "https://example.com/" + id,
    title: "Balenciaga Alaska Snow Boots Black EU 42",
    brand: resolveCanonicalBrand("Balenciaga"),
    price: { amount: price, currency: "USD" },
    listingType: "buy_now",
    market: { status: "active" },
    imageUrl: "https://example.com/img",
    fetchedAt: "2026-11-01T00:00:00Z",
    ...overrides,
  };
}
it("recognizes aliases while rejecting generic titles", () => {
  expect(pieceIdentity("Margiela", "Margiela Tabi boot")?.key).toEqual(
    pieceIdentity("Maison Margiela", "Maison Margiela Tabi boots EU 42")?.key,
  );
  expect(pieceIdentity("Balenciaga", "Balenciaga black leather boots")).toBeUndefined();
  expect(pieceIdentity("unknown brand", "Tabi boot")).toBeUndefined();
  expect(pieceIdentity("Unknown brand", "Balenciaga Alaska boots")?.key).toBe(
    pieceIdentity("Balenciaga", "Alaska snow boots")?.key,
  );
  expect(pieceIdentity("Unknown brand", "inspired by Balenciaga Alaska boots")).toBeUndefined();
  expect(pieceIdentity("Unknown brand", "MMM Tabi boots")?.key).toBe(
    pieceIdentity("Maison Margiela", "Tabi boots")?.key,
  );
  expect(pieceIdentity("Unknown brand", "Balenciaga style Alaska boots")).toBeUndefined();
});
it("distinguishes marked sizes from model numbers and preserves half sizes", () => {
  for (const tag of ["EU 42.5", "42,5 EU", "EU42.5", "Size: EU ４２.５"]) {
    const model = pieceIdentity("Balenciaga", "Track 2 sneakers " + tag, { size: "42.5" });
    expect(model?.taggedSize).toBe("EU 42.5");
    expect(model?.key).toBe(pieceIdentity("Balenciaga", "Track 2 sneaker")?.key);
    expect(model?.key).not.toBe(pieceIdentity("Balenciaga", "Track sneaker")?.key);
  }
  expect(readTaggedSize("Alaska boots size M", "m").label).toBe("M");
  expect(readTaggedSize("Alaska boots", "Size: EU42").label).toBe("EU 42");
  expect(readTaggedSize("Runner 2021 sneakers").label).toBeUndefined();
  expect(readTaggedSize("Alaska boots 42").label).toBeUndefined();
  expect(readTaggedSize("Alaska boots", "42").label).toBe("42");
});

it("does not present incompatible or multiple size tags as a single size", () => {
  for (const [title, size] of [
    ["Tabi boots US 9", "UK 9"],
    ["Tabi boots EU 42", "41"],
    ["Tabi boots EU 42 US 9", ""],
    ["Tabi boots size XL", "L"],
  ]) {
    expect(readTaggedSize(title, size)).toMatchObject({ label: undefined, conflict: true });
  }
});

it("rejects conflicting material and color variants across structured fields and titles", () => {
  const title = "Alaska Boots";
  const target = listing("target", 410, { title, material: "Leather", color: "Gray" });
  const offers = pieceOffers(target, [
    listing("suede", 50, { title: "Alaska Suede Boots Grey" }),
    listing("white", 70, { title, color: "White" }),
    listing("two-tone", 90, { title: "Alaska Boots Grey Black" }),
    listing("match", 220, { title: "Grey Alaska Leather Boots" }),
  ]);
  expect(offers.map((offer) => offer.id)).toEqual(["match"]);
});

it("separates fastenings without treating a closure as a model name", () => {
  const boot = (title: string) =>
    listing(title, 200, { title, brand: resolveCanonicalBrand("Margiela") });
  const offers = pieceOffers(boot("Maison Margiela Tabi lace-up boots EU 42"), [
    boot("Tabi zip boots"),
    boot("Tabi boots"),
    boot("Tabi slip-on boots"),
    boot("Tabi lace up boot"),
  ]);
  expect(offers.map((offer) => offer.title)).toEqual(["Tabi lace up boot"]);

  const key = (title: string) => pieceIdentity("Margiela", title)?.key;
  expect(key("Tabi zip-up boots")).toBe(key("Tabi zipped boot"));
  expect(key("Tabi side zipper boots")).toBe(key("Tabi side-zip boots"));
  expect(key("Tabi side zip boots")).not.toBe(key("Tabi back zip boots"));
  expect(key("Tabi slip on boots")).not.toBe(key("Tabi pull-on boots"));
  expect(key("Replica half-zip jacket")).not.toBe(key("Replica full-zip jacket"));
  expect(key("quarter zip sweater")).toBeUndefined();
  for (const closure of ["lace-up", "zipper", "side zip", "slip-on", "pull on"]) {
    expect(key(closure + " boots")).toBeUndefined();
  }
});

it("excludes a superseded price or invalid rate from same-piece USD research", () => {
  const original = { currency: "JPY", amount: 20000 };
  const comparison = {
    amount: 130,
    currency: "USD",
    exchangeRate: "0.0065",
    exchangeRateSource: "fixture",
    exchangeRateTimestamp: "2026-12-20",
    sourceAmountMinor: 20000,
    sourceCurrency: "JPY",
  };
  const item = listing("yen", 20000, { price: original, pricing: { original, comparison } });
  expect(usdCents(item)).toBe(13000);
  for (const change of [
    { sourceAmountMinor: 18000 },
    { amount: 120 },
    { exchangeRate: "Infinity" },
    { exchangeRateSource: " " },
  ]) {
    expect(
      usdCents({ ...item, pricing: { original, comparison: { ...comparison, ...change } } }),
    ).toBeUndefined();
  }
});

it("excludes an expired ask even while its marketplace state still says active", () => {
  const observedAt = "2020-01-01T00:00:00Z";
  const offers = pieceOffers(listing("current", 420), [
    listing("expired", 120, {
      freshness: { status: "fresh", observedAt, staleAt: "2020-01-02T00:00:00Z" },
    }),
    listing("fresh", 340, {
      freshness: { status: "fresh", observedAt, staleAt: "2099-01-01T00:00:00Z" },
    }),
  ]);
  expect(offers.map((item) => item.id)).toEqual(["fresh"]);
});
it("deduplicates, separates variants and sorts by verified USD amounts only", () => {
  const original = { currency: "JPY", amount: 45000, amountMinor: 45000 };
  const item = listing("a", 420);
  const converted = listing("b", 45000, {
    price: original,
    pricing: {
      original,
      display: {
        amount: 300,
        amountMinor: 30000,
        currency: "USD",
        exchangeRate: "0.0066666667",
        exchangeRateSource: "fixture",
        exchangeRateTimestamp: "2026-11-01",
        sourceCurrency: "JPY",
        sourceAmountMinor: 45000,
      },
    },
  });
  const unconverted = listing("c", 10, { price: original });
  expect(usdCents(unconverted)).toBeUndefined();
  const offers = pieceOffers(item, [
    item,
    listing("d", 345),
    converted,
    unconverted,
    converted,
    listing("e", 200, { title: "Alaska Snow Boots white" }),
    listing("f", 140, { market: { status: "sold" } }),
    listing("g", 210, { listingType: "auction" }),
    listing("h", 190, { sourceUrl: item.sourceUrl }),
    listing("i", 150, { brand: resolveCanonicalBrand("Gucci") }),
  ]);
  expect(offers.map((o) => o.id)).toEqual(["b", "d", "c"]);
});
