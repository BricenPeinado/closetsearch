import { describe, expect, it, vi } from "vitest";
import {
  convertMoneyWithQuote,
  createReferenceRateProvider,
  ExchangeRateService,
  type ExchangeRateQuote,
} from "./exchangeRateService.js";

const quote: ExchangeRateQuote = {
  baseCurrency: "USD",
  fetchedAt: "2026-07-24T12:00:00.000Z",
  quoteCurrency: "EUR",
  rate: "0.91666667",
  source: "deterministic-fixture",
};

describe("exchangeRateService", () => {
  it("uses the same currency scale as ingestion and rejects conflicting precision", () => {
    const isk = { amount: 12000, currency: "ISK" };
    const rate = { ...quote, baseCurrency: "ISK", quoteCurrency: "USD", rate: "0.0075" };
    expect(convertMoneyWithQuote(isk, rate)).toMatchObject({
      sourceAmountMinor: 12000,
      amountMinor: 9000,
    });
    expect(convertMoneyWithQuote({ ...isk, fractionDigits: 2 }, rate)).toBeUndefined();
    expect(convertMoneyWithQuote({ ...isk, amountMinor: 11999 }, rate)).toBeUndefined();
    expect(convertMoneyWithQuote({ ...isk, amount: 12000.5 }, rate)).toBeUndefined();
  });

  it("does not cache quotes without source and time", async () => {
    const getRate = vi
      .fn()
      .mockResolvedValueOnce({ ...quote, source: " " })
      .mockResolvedValueOnce({ ...quote, fetchedAt: "invalid" })
      .mockResolvedValueOnce(quote);
    const service = new ExchangeRateService({ provider: { getRate } });
    const price = { amount: 180, currency: "USD" };
    await expect(service.convert(price, "EUR")).resolves.toBeUndefined();
    await expect(service.convert(price, "EUR")).resolves.toBeUndefined();
    await expect(service.convert(price, "EUR")).resolves.toMatchObject({ amount: 165 });
    expect(getRate).toHaveBeenCalledTimes(3);
  });
  it("coalesces FX lookups and rejects stale quotes and unsupported currency inputs", async () => {
    const now = () => Date.parse("2026-06-16T15:00:00Z");
    const request = vi.fn(async () =>
      Response.json({ base: "JPY", quote: "USD", rate: 0.0064, date: "2026-06-15" }),
    );
    const provider = createReferenceRateProvider(request, now);
    const result = await Promise.all(
      Array.from({ length: 20 }, () => provider.getRate("JPY", "USD")),
    );
    expect(request).toHaveBeenCalledTimes(1);
    expect(result[0]).toMatchObject({ source: "ECB via Frankfurter", rate: "0.0064" });
    await expect(provider.getRate("JPY/", "USD")).resolves.toBeUndefined();
    request.mockImplementation(async () =>
      Response.json({ base: "JPY", quote: "USD", rate: 0.0064, date: "2026-05-10" }),
    );
    await expect(provider.getRate("JPY", "USD")).resolves.toBeUndefined();
    await expect(provider.getRate("JPY", "USD")).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("converts exact minor units with deterministic rounding and provenance", () => {
    expect(
      convertMoneyWithQuote(
        {
          amount: 180,
          amountMinor: 18_000,
          currency: "USD",
          fractionDigits: 2,
        },
        quote,
      ),
    ).toEqual({
      amount: 165,
      amountMinor: 16_500,
      currency: "EUR",
      exchangeRate: "0.91666667",
      exchangeRateSource: "deterministic-fixture",
      exchangeRateTimestamp: "2026-07-24T12:00:00.000Z",
      fractionDigits: 2,
      sourceAmountMinor: 18_000,
      sourceCurrency: "USD",
    });
  });

  it("handles target currencies without fractional minor units", () => {
    expect(
      convertMoneyWithQuote(
        {
          amount: 1,
          amountMinor: 100,
          currency: "USD",
          fractionDigits: 2,
        },
        {
          ...quote,
          quoteCurrency: "JPY",
          rate: "150.5",
        },
      ),
    ).toMatchObject({
      amount: 151,
      amountMinor: 151,
      currency: "JPY",
      fractionDigits: 0,
    });
  });

  it("uses fresh cache, then bounded stale cache on provider failure", async () => {
    let now = 1_000;
    let requestCount = 0;
    const service = new ExchangeRateService({
      cacheTtlMs: 100,
      maxStalenessMs: 1_000,
      now: () => now,
      provider: {
        async getRate() {
          requestCount += 1;

          if (requestCount > 1) {
            throw new Error("provider unavailable");
          }

          return quote;
        },
      },
    });
    const money = {
      amount: 180,
      amountMinor: 18_000,
      currency: "USD",
      fractionDigits: 2,
    };

    await expect(service.convert(money, "EUR")).resolves.toMatchObject({
      amountMinor: 16_500,
    });
    await expect(service.convert(money, "EUR")).resolves.toMatchObject({
      amountMinor: 16_500,
    });
    expect(requestCount).toBe(1);

    now += 200;
    await expect(service.convert(money, "EUR")).resolves.toMatchObject({
      amountMinor: 16_500,
    });
    expect(requestCount).toBe(2);

    now += 1_001;
    await expect(service.convert(money, "EUR")).resolves.toBeUndefined();
  });

  it("never relabels original money when conversion is unavailable", async () => {
    const service = new ExchangeRateService({
      provider: {
        async getRate() {
          return undefined;
        },
      },
    });

    await expect(
      service.convert(
        {
          amount: 100,
          amountMinor: 10_000,
          currency: "USD",
        },
        "EUR",
      ),
    ).resolves.toBeUndefined();
  });
});
