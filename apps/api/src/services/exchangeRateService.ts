import {
  convertMoneyWithQuote,
  isUsableExchangeRate,
  listedConversion,
  type ConvertedMoney,
  type ExchangeRateQuote,
  type Listing,
  type Money,
} from "@closetsearch/shared";
export { convertMoneyWithQuote, type ExchangeRateQuote };
export interface ExchangeRateProvider {
  getRate(baseCurrency: string, quoteCurrency: string): Promise<ExchangeRateQuote | undefined>;
}

export interface ExchangeRateServiceOptions {
  cacheTtlMs?: number;
  maxStalenessMs?: number;
  now?: () => number;
  provider: ExchangeRateProvider;
}

interface CachedRate {
  cachedAt: number;
  quote: ExchangeRateQuote;
}

const defaultCacheTtlMs = 60 * 60 * 1_000;
const defaultMaxStalenessMs = 36 * 60 * 60 * 1_000;

function normalizeCurrency(value: string) {
  return value.trim().toUpperCase();
}

export class ExchangeRateService {
  private readonly cache = new Map<string, CachedRate>();
  private readonly cacheTtlMs: number;
  private readonly maxStalenessMs: number;
  private readonly now: () => number;

  constructor(private readonly options: ExchangeRateServiceOptions) {
    this.cacheTtlMs = options.cacheTtlMs ?? defaultCacheTtlMs;
    this.maxStalenessMs = options.maxStalenessMs ?? defaultMaxStalenessMs;
    this.now = options.now ?? Date.now;
  }

  async convert(money: Money, displayCurrency: string): Promise<ConvertedMoney | undefined> {
    const baseCurrency = normalizeCurrency(money.currency);
    const quoteCurrency = normalizeCurrency(displayCurrency);

    if (!baseCurrency || !quoteCurrency || baseCurrency === quoteCurrency) {
      return undefined;
    }

    const quote = await this.getRate(baseCurrency, quoteCurrency);
    return quote ? convertMoneyWithQuote(money, quote) : undefined;
  }

  clear() {
    this.cache.clear();
  }

  private async getRate(baseCurrency: string, quoteCurrency: string) {
    const key = `${baseCurrency}:${quoteCurrency}`;
    const now = this.now();
    const cached = this.cache.get(key);

    if (cached && now - cached.cachedAt <= this.cacheTtlMs) {
      return cached.quote;
    }

    try {
      const quote = await this.options.provider.getRate(baseCurrency, quoteCurrency);

      if (
        quote &&
        normalizeCurrency(quote.baseCurrency) === baseCurrency &&
        normalizeCurrency(quote.quoteCurrency) === quoteCurrency &&
        isUsableExchangeRate(quote)
      ) {
        this.cache.set(key, {
          cachedAt: now,
          quote,
        });
        return quote;
      }
    } catch {
      // A recent cached quote is safer than relabeling an unconverted amount.
    }

    if (cached && now - cached.cachedAt <= this.maxStalenessMs) {
      return cached.quote;
    }

    return undefined;
  }
}

// Only currency codes leave this process. Suppress duplicate requests across
// concurrent results and back off briefly after failures or unsupported pairs.
export function createReferenceRateProvider(request = fetch, now = Date.now): ExchangeRateProvider {
  const pending = new Map<string, Promise<ExchangeRateQuote | undefined>>();
  const retryAt = new Map<string, number>();
  const supported = new Set([
    "USD",
    "EUR",
    "GBP",
    "JPY",
    "CAD",
    "AUD",
    "CHF",
    "HKD",
    "KRW",
    "SEK",
    "DKK",
    "NOK",
    "CNY",
    "NZD",
    "SGD",
    "PLN",
    "MXN",
    "INR",
    "BRL",
    "THB",
    "ZAR",
    "IDR",
    "PHP",
    "MYR",
    "ILS",
    "CZK",
    "HUF",
    "RON",
    "TRY",
    "ISK",
  ]);
  return {
    async getRate(base, quote) {
      if (!supported.has(base) || !supported.has(quote)) return;
      const pair = base + "/" + quote;
      if ((retryAt.get(pair) ?? 0) > now()) return;
      const active = pending.get(pair);
      if (active) return active;
      const task = (async () => {
        const response = await request(
          "https://api.frankfurter.dev/v2/rate/" + pair + "?providers=ECB",
          { redirect: "error", signal: AbortSignal.timeout(1500) },
        );
        if (!response.ok) return;
        const data = (await response.json()) as {
          base: string;
          quote: string;
          date: string;
          rate: number;
        };
        if (
          data?.base !== base ||
          data.quote !== quote ||
          !Number.isFinite(data.rate) ||
          data.rate <= 0 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(data.date)
        )
          return;
        const date = Date.parse(data.date + "T00:00:00Z");
        if (
          !Number.isFinite(date) ||
          date > now() ||
          now() - date > 5 * 86400000 ||
          new Date(date).toISOString().slice(0, 10) !== data.date
        )
          return;
        return {
          baseCurrency: base,
          quoteCurrency: quote,
          source: "ECB via Frankfurter",
          rate: String(data.rate),
          fetchedAt: new Date(date).toISOString(),
        };
      })().catch(() => undefined);
      pending.set(pair, task);
      try {
        const result = await task;
        if (!result) retryAt.set(pair, now() + 60000);
        else retryAt.delete(pair);
        return result;
      } finally {
        pending.delete(pair);
      }
    },
  };
}

export const exchangeRateService = new ExchangeRateService({
  provider:
    process.env.NODE_ENV === "test" || process.env.VITEST || process.env.FX_ENABLED === "false"
      ? {
          async getRate() {
            return undefined;
          },
        }
      : createReferenceRateProvider(),
});

// Keep unconverted prices in separate currency groups after all comparable
// offers, even when sorting high to low. Never rank yen as if they were dollars.
export function compareDisplayPrices(
  left: Listing,
  right: Listing,
  direction: "price_asc" | "price_desc",
  currency: string,
) {
  const target = normalizeCurrency(currency);
  const price = (item: Listing) => {
    const original = item.pricing?.original ?? item.price;
    if (original.currency === target) return original;
    return listedConversion(item, target) ?? original;
  };
  const a = price(left),
    b = price(right);
  if (a.currency !== b.currency) {
    if (a.currency === target) return -1;
    if (b.currency === target) return 1;
    return a.currency.localeCompare(b.currency);
  }
  return direction === "price_asc" ? a.amount - b.amount : b.amount - a.amount;
}

export async function applyDisplayCurrency(
  listings: Listing[],
  displayCurrency: string | undefined,
  service = exchangeRateService,
) {
  const normalizedDisplayCurrency = displayCurrency
    ? normalizeCurrency(displayCurrency)
    : undefined;

  if (!normalizedDisplayCurrency) {
    return listings;
  }

  return Promise.all(
    listings.map(async (listing) => {
      const original = listing.pricing?.original ?? listing.price;
      const display =
        (await service.convert(original, normalizedDisplayCurrency)) ??
        listedConversion(listing, normalizedDisplayCurrency);

      return {
        ...listing,
        pricing: {
          ...listing.pricing,
          display,
          original,
        },
      };
    }),
  );
}
