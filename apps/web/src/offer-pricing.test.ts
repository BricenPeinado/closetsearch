import { expect, it } from "vitest";
import type { Listing } from "@closetsearch/shared";
import { compareShippingQuotes, offerShippingSummary, quoteWithShipping } from "./offer-pricing";

const usd = (amount: number) => ({ amount, currency: "USD" });
const item = { price: usd(345), listingType: "buy_now", market: { status: "active" } } as Listing;

it("accepts explicit free shipping and adds a buyer quote once, ignoring estimated landed cost", () => {
  expect(quoteWithShipping({ ...item, shipping: { isFree: true } })).toMatchObject({
    cents: 34500,
  });
  expect(
    quoteWithShipping({
      ...item,
      pricing: { original: item.price, shipping: usd(12.15), landed: usd(400) },
      shipping: { cost: usd(12.15), payer: "buyer" },
    }),
  ).toMatchObject({ cents: 35715 });
});

it("uses a single USD subtotal on cards and details, never a supplied landed estimate", () => {
  const paid = {
    ...item,
    pricing: { original: item.price, shipping: usd(12.15), landed: usd(400) },
    shipping: { destinationCountry: " us ", cost: usd(12.15) },
  };
  expect(offerShippingSummary(paid, "en-US")).toEqual({
    delivery: "Shipping $12.15",
    destination: "US",
    subtotal: "$357.15",
    cardText: "$357.15 incl. shipping to US",
  });
  expect(offerShippingSummary({ ...item, shipping: { isFree: true } }, "en-US")).toMatchObject({
    delivery: "Free shipping",
    subtotal: "$345.00",
  });
  expect(offerShippingSummary({ ...item, listingType: "auction" })).toBeUndefined();
  expect(offerShippingSummary({ ...item, market: { status: "sold" } })).toBeUndefined();
});

it("ranks quotes to the reference country before other, unknown and incomplete quotes", () => {
  const quote = (amount: number, destinationCountry?: string) =>
    quoteWithShipping({
      ...item,
      price: usd(amount),
      shipping: { isFree: true, destinationCountry },
    });
  const home = quote(410, " us ");
  const cheaper = quote(345, "US");
  const other = quote(310, "CA");
  const unknown = quote(200);
  const missing = quoteWithShipping(item);
  const offers = [missing, unknown, other, home, cheaper];
  const sorted = (country?: string) =>
    [...offers].sort((a, b) => compareShippingQuotes(a, b, country));
  expect(sorted("US")).toEqual([cheaper, home, other, unknown, missing]);
  expect(sorted("CA")).toEqual([other, cheaper, home, unknown, missing]);
  expect(sorted()).toEqual([other, cheaper, home, unknown, missing]);
  for (const placeholder of ["", "unknown", "worldwide", "XX", "ZZ", "EU", "N/A"]) {
    expect(quote(200, placeholder)).toEqual(unknown);
  }
});

it("keeps a verified local shipping fee when no USD quote is available", () => {
  const yen = {
    ...item,
    price: { amount: 20001, currency: "JPY" },
    shipping: { cost: { amount: 1001, currency: "JPY" } },
  };
  expect(offerShippingSummary(yen, "en-US")).toMatchObject({
    delivery: "Shipping ¥1,001",
    subtotal: undefined,
    cardText: "Shipping ¥1,001 · USD subtotal unavailable",
  });
});

it.each([
  {},
  { shipping: { payer: "seller" } },
  { shipping: { available: false, isFree: true } },
  { shipping: { payer: "shared", cost: usd(12) } },
  { shipping: { payer: "seller", cost: usd(12) } },
  { shipping: { isFree: true, cost: usd(12) } },
  { shipping: { cost: usd(-1) } },
  { shipping: { cost: { amount: 40, currency: "JPY" } } },
  { shipping: { cost: usd(0) }, pricing: { original: item.price, shipping: usd(40) } },
  { shipping: { isFree: true }, marketplaceLimitations: { proxyPurchaseRequired: true } },
  { shipping: { isFree: true }, market: { status: "sold" } },
  { shipping: { isFree: true }, freshness: { status: "stale" } },
])("does not rank an incomplete or incompatible shipping quote (%j)", (override) => {
  const listing = { ...item, ...override } as Listing;
  expect(quoteWithShipping(listing).cents).toBeUndefined();
  expect(offerShippingSummary(listing)?.subtotal).toBeUndefined();
});

it("converts the combined yen amount once with the verified item rate", () => {
  const original = { currency: "JPY", amount: 20001 };
  const display = {
    currency: "USD",
    amount: 130.01,
    sourceAmountMinor: 20001,
    sourceCurrency: "JPY",
    exchangeRate: "0.0065",
    exchangeRateSource: "fixture",
    exchangeRateTimestamp: "2026-12-22",
  };
  const yen = {
    ...item,
    price: original,
    shipping: { cost: { currency: "JPY", amount: 1001 } },
    pricing: { original, display },
  };
  expect(quoteWithShipping(yen).cents).toBe(13651);
  expect(offerShippingSummary(yen, "en-US")?.subtotal).toBe("$136.51");
  expect(
    quoteWithShipping({
      ...yen,
      pricing: { original, display: { ...display, sourceAmountMinor: 20000 } },
    }).cents,
  ).toBeUndefined();
});
