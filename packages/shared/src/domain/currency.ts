import type { ConvertedMoney, Listing, Money } from "./listing.js";

export interface ExchangeRateQuote {
  baseCurrency: string;
  fetchedAt: string;
  quoteCurrency: string;
  rate: string;
  source: string;
}

const zeroFractionCurrencies = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "ISK",
  "JPY",
  "KMF",
  "KRW",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

const threeFractionCurrencies = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

export function getCurrencyFractionDigits(currency: string): number {
  const code = normalizeCurrency(currency);
  if (zeroFractionCurrencies.has(code)) {
    return 0;
  }

  if (threeFractionCurrencies.has(code)) {
    return 3;
  }

  return 2;
}

function normalizeCurrency(value: string) {
  return value.trim().toUpperCase();
}

function parsePositiveDecimal(value: string) {
  const normalizedValue = value.trim();

  if (normalizedValue.length > 64 || !/^\d+(?:\.\d+)?$/.test(normalizedValue)) {
    return undefined;
  }

  const [integerPart, fractionalPart = ""] = normalizedValue.split(".");
  const denominator = 10n ** BigInt(fractionalPart.length);
  const numerator = BigInt(`${integerPart}${fractionalPart}`);

  if (numerator <= 0n) {
    return undefined;
  }

  return { denominator, numerator };
}

export function exactMinorUnits(money: Money) {
  const digits = getCurrencyFractionDigits(money.currency);
  if (money.fractionDigits !== undefined && money.fractionDigits !== digits) return;
  const scale = 10 ** digits;
  const amountMinor = money.amountMinor ?? Math.round(money.amount * scale);
  if (Number.isSafeInteger(amountMinor) && amountMinor / scale === money.amount) return amountMinor;
}

export function convertMoneyWithQuote(
  money: Money,
  quote: ExchangeRateQuote,
): ConvertedMoney | undefined {
  const sourceCurrency = normalizeCurrency(money.currency);
  const targetCurrency = normalizeCurrency(quote.quoteCurrency);
  const amountMinor = exactMinorUnits(money);
  const parsedRate = parsePositiveDecimal(quote.rate);

  if (
    !/^[A-Z]{3}$/.test(sourceCurrency) ||
    !/^[A-Z]{3}$/.test(targetCurrency) ||
    sourceCurrency !== normalizeCurrency(quote.baseCurrency) ||
    amountMinor === undefined ||
    amountMinor < 0 ||
    !parsedRate ||
    !hasProvenance(quote)
  ) {
    return undefined;
  }

  const sourceFractionDigits = money.fractionDigits ?? getCurrencyFractionDigits(sourceCurrency);
  const targetFractionDigits = getCurrencyFractionDigits(targetCurrency);
  const numerator =
    BigInt(amountMinor) * parsedRate.numerator * 10n ** BigInt(targetFractionDigits);
  const denominator = parsedRate.denominator * 10n ** BigInt(sourceFractionDigits);
  const roundedMinor = (numerator + denominator / 2n) / denominator;
  const convertedMinor = Number(roundedMinor);

  if (!Number.isSafeInteger(convertedMinor)) {
    return undefined;
  }

  return {
    amount: convertedMinor / 10 ** targetFractionDigits,
    amountMinor: convertedMinor,
    currency: targetCurrency,
    exchangeRate: quote.rate,
    exchangeRateSource: quote.source,
    exchangeRateTimestamp: quote.fetchedAt,
    fractionDigits: targetFractionDigits,
    sourceAmountMinor: amountMinor,
    sourceCurrency,
  };
}

function hasProvenance(quote: ExchangeRateQuote) {
  return !!quote.source.trim() && Number.isFinite(Date.parse(quote.fetchedAt));
}

export function isUsableExchangeRate(quote: ExchangeRateQuote): boolean {
  return hasProvenance(quote) && !!parsePositiveDecimal(quote.rate);
}

// Recompute with the original minor units. A valid quote for an earlier
// asking price must not make the current listing look like a bargain.
export function verifiedConversion(
  original: Money,
  converted: ConvertedMoney | undefined,
  target: string,
) {
  if (!converted || converted.currency !== target || target === original.currency) return;
  const expected = convertMoneyWithQuote(original, {
    baseCurrency: converted.sourceCurrency,
    quoteCurrency: target,
    fetchedAt: converted.exchangeRateTimestamp,
    rate: converted.exchangeRate,
    source: converted.exchangeRateSource,
  });
  if (
    expected &&
    expected.sourceAmountMinor === converted.sourceAmountMinor &&
    expected.amount === converted.amount &&
    (converted.amountMinor === undefined || expected.amountMinor === converted.amountMinor) &&
    (converted.fractionDigits === undefined || expected.fractionDigits === converted.fractionDigits)
  )
    return expected;
}

export function listedConversion(item: Listing, target: string) {
  const original = item.pricing?.original ?? item.price;
  return (
    verifiedConversion(original, item.pricing?.display, target) ??
    verifiedConversion(original, item.pricing?.comparison, target)
  );
}
