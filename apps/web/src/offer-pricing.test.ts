import { expect, it } from "vitest";
import type { Listing } from "@closetsearch/shared";
import { quoteWithShipping } from "./offer-pricing";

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
  expect(quoteWithShipping({ ...item, ...override } as Listing).cents).toBeUndefined();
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
  expect(
    quoteWithShipping({
      ...yen,
      pricing: { original, display: { ...display, sourceAmountMinor: 20000 } },
    }).cents,
  ).toBeUndefined();
});
