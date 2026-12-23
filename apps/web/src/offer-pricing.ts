import {
  convertMoneyWithQuote,
  exactMinorUnits,
  getCurrencyFractionDigits,
  listedConversion,
  listingStatus,
  type Listing,
  type Money,
} from "@closetsearch/shared";
import { formatMinorMoney, formatMoney } from "./product-formatting";

interface ShippingQuote {
  cents?: number;
  cost?: Money;
  note?: string;
  destination?: string;
}

const regions = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });

function shippingCountry(value?: string) {
  const code = value?.trim().toUpperCase();
  // Two identical placeholders or broad regions are not a delivery country.
  if (!code || !/^[A-Z]{2}$/.test(code) || /^(EU|EZ|UN|XA|XB|ZZ)$/.test(code)) return;
  return regions.of(code) ? code : undefined;
}

export function compareShippingQuotes(
  a: ShippingQuote | undefined,
  b: ShippingQuote | undefined,
  destination?: string,
) {
  function group(quote?: ShippingQuote) {
    if (quote?.cents === undefined) return 3;
    if (!quote.destination) return 2;
    return quote.destination === destination ? 0 : 1;
  }
  // The incoming order is by item price. Preserve it for incomplete quotes.
  return group(a) - group(b) || (a?.cents ?? 0) - (b?.cents ?? 0);
}

/** A quoted subtotal, never a prediction of checkout fees or delivery eligibility. */
export function quoteWithShipping(item: Listing): ShippingQuote {
  if (item.listingType !== "buy_now" || listingStatus(item) !== "active")
    return { note: "No current offer" };
  const limits = item.marketplaceLimitations;
  const shipping = item.shipping;
  if (limits?.proxyPurchaseRequired || limits?.internationalShipping === "proxy_only")
    return { note: "Proxy shipping required" };
  if (shipping?.available === false) return { note: "Shipping unavailable" };
  if (limits?.internationalShipping === "domestic_only" || shipping?.type === "domestic_only")
    return { note: "Domestic shipping only" };
  const original = item.pricing?.original ?? item.price;
  const cost =
    item.pricing?.shipping ??
    shipping?.cost ??
    (shipping?.isFree ? { amount: 0, currency: original.currency } : undefined);
  const missing = { note: "Shipping unconfirmed" };
  if (!cost || cost.currency !== original.currency || shipping?.payer === "shared") return missing;
  const fee = exactMinorUnits(cost);
  if (
    fee === undefined ||
    fee < 0 ||
    (fee > 0 && (shipping?.isFree || shipping?.payer === "seller")) ||
    (fee === 0 && shipping?.isFree === false) ||
    (shipping?.cost &&
      (shipping.cost.currency !== cost.currency || exactMinorUnits(shipping.cost) !== fee))
  )
    return missing;

  const price = exactMinorUnits(original);
  const unavailable = { note: "USD subtotal unavailable" };
  if (price === undefined || price <= 0 || !Number.isSafeInteger(price + fee)) return unavailable;
  const total = price + fee;
  const destination = shippingCountry(shipping?.destinationCountry);
  if (original.currency === "USD") return { cents: total, cost, destination };

  // Round after adding in source currency so two partial cents cannot inflate the total.
  const fx = listedConversion(item, "USD");
  if (!fx) return { ...unavailable, cost, destination };
  const converted = convertMoneyWithQuote(
    {
      amount: total / 10 ** getCurrencyFractionDigits(original.currency),
      amountMinor: total,
      currency: original.currency,
    },
    {
      baseCurrency: original.currency,
      quoteCurrency: "USD",
      rate: fx.exchangeRate,
      source: fx.exchangeRateSource,
      fetchedAt: fx.exchangeRateTimestamp,
    },
  );
  return converted?.amountMinor
    ? { cents: converted.amountMinor, cost, destination }
    : { ...unavailable, cost, destination };
}

/** Keep current asks separate from historical prices and auction estimates. */
export function offerShippingSummary(item: Listing, locale?: string) {
  if (item.listingType !== "buy_now" || listingStatus(item) !== "active") return;
  const { cents, cost, destination, note } = quoteWithShipping(item);
  const reason = note ?? "Shipping unconfirmed";
  const delivery = !cost
    ? reason
    : cost.amount === 0
      ? "Free shipping"
      : "Shipping " + formatMoney(cost, locale);
  const subtotal = cents === undefined ? undefined : formatMinorMoney(cents, "USD", locale);
  const route = destination ? " to " + destination : "";
  return {
    delivery,
    destination,
    subtotal,
    cardText: subtotal
      ? subtotal + " incl. shipping" + route
      : cost
        ? delivery + route + " · " + reason
        : reason,
  };
}
