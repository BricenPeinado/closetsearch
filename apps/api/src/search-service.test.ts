import type { Listing } from "@closetsearch/shared";
import { describe, expect, it } from "vitest";
import { sortListingsForSearch } from "./search-service.js";
import {
  applyDisplayCurrency,
  convertMoneyWithQuote,
  ExchangeRateService,
} from "./services/exchangeRateService.js";
import { sanitizeProviderListing } from "./providers/listing-sanitizer.js";

function createListing(id: string, amount: number, currency: string): Listing {
  return {
    brand: {
      id: "brand:test",
      name: "Test",
      slug: "test",
    },
    fetchedAt: "2026-07-24T12:00:00.000Z",
    id,
    imageUrl: "https://images.example.com/item.jpg",
    listingType: "buy_now",
    price: {
      amount,
      currency,
    },
    providerId: "fixture",
    providerListingId: id,
    source: {
      id: "fixture",
      name: "Fixture",
    },
    sourceUrl: `https://market.example/items/${id}`,
    title: id,
  };
}

describe("search price sorting", () => {
  const yen = createListing("yen", 20_000, "JPY");
  const dollar = createListing("dollar", 150, "USD");
  const comparison = convertMoneyWithQuote(yen.price, {
    baseCurrency: "JPY",
    quoteCurrency: "USD",
    rate: "0.0065",
    source: "fixture",
    fetchedAt: yen.fetchedAt,
  })!;
  const offline = new ExchangeRateService({
    provider: {
      async getRate() {
        return undefined;
      },
    },
  });

  it("displays the same verified fallback used for price sorting during an FX outage", async () => {
    const listing = { ...yen, pricing: { original: yen.price, comparison } };
    const items = await applyDisplayCurrency([dollar, listing], "USD", offline);
    const [first] = sortListingsForSearch(items, "price_asc", "USD");
    expect(first.price).toEqual(yen.price);
    expect(first.pricing?.display).toEqual(comparison);
    expect(first.pricing?.display?.amount).toBe(130);
  });

  it.each([
    { sourceAmountMinor: 19_000 },
    { sourceCurrency: "KRW" },
    { exchangeRate: "0.005" },
    { exchangeRateSource: "   " },
    { exchangeRateTimestamp: "unknown" },
    { amount: 1, amountMinor: 100 },
  ])("never ranks an inconsistent quote as a bargain (%j)", (change) => {
    const listing = {
      ...yen,
      pricing: { original: yen.price, display: { ...comparison, ...change } },
    };
    expect(sortListingsForSearch([listing, dollar], "price_asc", "USD")[0].id).toBe("dollar");
  });

  it("keeps the original listing but drops a price conversion from an earlier ask at ingestion", () => {
    const listing = sanitizeProviderListing({
      ...yen,
      providerId: "mock",
      source: { id: "mock", name: "Test provider" },
      pricing: {
        original: yen.price,
        comparison: { ...comparison, sourceAmountMinor: 18_000 },
      },
    });
    expect(listing?.price).toEqual(yen.price);
    expect(listing?.pricing?.comparison).toBeUndefined();
  });

  it("sorts comparable same-currency values deterministically", () => {
    expect(
      sortListingsForSearch(
        [createListing("b", 200, "USD"), createListing("a", 100, "USD")],
        "price_asc",
      ).map((listing) => listing.id),
    ).toEqual(["a", "b"]);
  });

  it("does not compare unconverted values from different currencies", () => {
    const listings = [createListing("usd", 100, "USD"), createListing("jpy", 10_000, "JPY")];

    expect(sortListingsForSearch(listings, "price_asc").map((listing) => listing.id)).toEqual([
      "usd",
      "jpy",
    ]);
  });

  it("groups unavailable currencies after the target currency in both directions", () => {
    const items = [
      createListing("foreign", 300, "JPY"),
      createListing("cheap", 250, "USD"),
      createListing("other", 399, "USD"),
    ];
    expect(sortListingsForSearch(items, "price_asc").map((item) => item.id)).toEqual([
      "cheap",
      "other",
      "foreign",
    ]);
    expect(sortListingsForSearch(items, "price_desc").map((item) => item.id)).toEqual([
      "other",
      "cheap",
      "foreign",
    ]);
  });

  it("uses converted display money when every listing shares the target currency", () => {
    const expensive = createListing("expensive", 100, "USD");
    const cheaper = createListing("cheaper", 20_000, "JPY");
    expensive.pricing = {
      display: {
        amount: 90,
        amountMinor: 9_000,
        currency: "EUR",
        exchangeRate: "0.9",
        exchangeRateSource: "fixture",
        exchangeRateTimestamp: "2026-07-24T12:00:00.000Z",
        sourceAmountMinor: 10_000,
        sourceCurrency: "USD",
      },
      original: expensive.price,
    };
    cheaper.pricing = {
      display: {
        amount: 80,
        amountMinor: 8_000,
        currency: "EUR",
        exchangeRate: "0.004",
        exchangeRateSource: "fixture",
        exchangeRateTimestamp: "2026-07-24T12:00:00.000Z",
        sourceAmountMinor: 20_000,
        sourceCurrency: "JPY",
      },
      original: cheaper.price,
    };

    expect(
      sortListingsForSearch([expensive, cheaper], "price_asc", "EUR").map((listing) => listing.id),
    ).toEqual(["cheaper", "expensive"]);
  });
});
