import { test, expect } from "@playwright/test";
import type { Listing, SearchResponse } from "@closetsearch/shared";

test("brand search → model offers → same tagged size → another detail", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#global-search-input");
  await input.fill("Balenciaga");
  await input.press("Enter");
  await expect(page.locator(".listing-card__link")).toHaveCount(4);
  await expect(page.getByText("$432.00 incl. shipping to US", { exact: true })).toBeVisible();
  await page
    .getByRole("heading", { name: "Balenciaga Alaska Snow Boots Black EU 42", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Description", exact: true })).toBeVisible();
  const pricing = page.locator(".listing-detail__pricing");
  await expect(pricing).toContainText("Shipping $12.00");
  await expect(pricing).toContainText("$432.00");
  const panel = page.getByRole("region", { name: "Compare prices" });
  await expect(panel.locator("li")).toHaveCount(2);
  const jump = page.getByRole("button", { name: "Jump to price comparison" });
  const heading = panel.getByRole("heading", { name: "Compare prices" });
  const detailUrl = page.url();
  const historyLength = await page.evaluate(() => window.history.length);
  await jump.press("Enter");
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: 1 });
  const bar = page.locator(".topbar");
  const bottom = await bar.evaluate((el) => el.getBoundingClientRect().bottom);
  expect(await heading.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(bottom);
  await expect(panel).toContainText("$420.00 before shipping");
  await expect(panel.locator("li").first()).toContainText("310");
  const shipping = panel.getByRole("checkbox", { name: "Include quoted shipping" });
  await shipping.check();
  await expect(panel).toContainText("$432.00");
  await expect(panel).toContainText("$87.00 less");
  await expect(panel.locator("li").first()).toContainText("Free shipping");
  await expect(panel.locator("li").last()).toContainText("$358.00");
  const size = panel.getByRole("button", { name: "Size EU 42 only" });
  await size.click();
  await panel.getByRole("button", { name: "Back to listing" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await jump.click();
  await expect(shipping).toBeChecked();
  await expect(size).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(detailUrl);
  expect(await page.evaluate(() => window.history.length)).toBe(historyLength);
  await size.click();
  await shipping.uncheck();
  await expect(panel.locator("li").first()).toContainText("310");
  await size.click();
  await expect(panel.locator("li")).toHaveCount(1);
  await expect(panel).toContainText("345");
  await page.getByText("Estimate resale proceeds", { exact: true }).click();
  await page.getByLabel("Resale price (USD)").fill("510");
  await page.getByLabel("Selling fee (%)").fill("10");
  await page.getByLabel("Other costs (USD)").fill("20");
  await expect(page.locator(".resale-calculator output")).toHaveText(
    "Selling fee $51.00 · Estimated profit $19.00",
  );
  await panel.locator("li a").click();
  await expect(
    page.getByRole("heading", { name: "Balenciaga Alaska Boots Black EU 42", level: 1 }),
  ).toBeVisible();
  await page.reload();
  await expect(panel.locator("li")).toHaveCount(2);
});

test("shipping savings agree with the first offer for the same destination", async ({ page }) => {
  const api = "http://127.0.0.1:4400";
  const response = await page.request.get(api + "/search?q=Balenciaga");
  const samples = (await response.json()) as SearchResponse;
  const [target, domestic, foreign, unknown] = samples.listings;

  function free(item: Listing, amount: number, destinationCountry?: string): Listing {
    const price = { amount, currency: "USD" };
    return {
      ...item,
      title: target.title,
      price,
      pricing: { original: price },
      shipping: { isFree: true, destinationCountry },
    };
  }
  const path = "/listings/" + encodeURIComponent(target.id);
  await page.route(api + path, (route) => route.fulfill({ json: { listing: target } }));
  await page.route(api + "/search?**", (route) =>
    route.fulfill({
      json: {
        ...samples,
        listings: [free(foreign, 310, "CA"), free(unknown, 280, "ZZ"), free(domestic, 345, "US")],
        pagination: { page: 1, pageSize: 48, hasMore: false },
      },
    }),
  );
  await page.goto(path);
  const panel = page.getByRole("region", { name: "Compare prices" });
  const rows = panel.locator("li");
  await expect(rows.first()).toContainText("$280.00");
  const shipping = panel.getByRole("checkbox", { name: "Include quoted shipping" });
  await shipping.check();
  await expect(rows.first()).toContainText("$345.00");
  await expect(rows.nth(1)).toContainText("Different destination");
  await expect(rows.last()).toContainText("Destination unknown");
  await expect(panel).toContainText("$87.00 less");
  await shipping.uncheck();
  await expect(rows.first()).toContainText("$280.00");
  await expect(panel).toContainText("$140.00 less");

  target.shipping = { ...target.shipping, destinationCountry: "ZZ" };
  await page.reload();
  await shipping.check();
  await expect(panel).toContainText("No destination to compare against");
  await expect(panel).not.toContainText(" less.");
});

test("keeps selected size, deduplicates and sorts USD offers after a failed next page", async ({
  page,
}) => {
  const api = "http://127.0.0.1:4400";
  const samples = (await (
    await page.request.get(api + "/search?q=Balenciaga")
  ).json()) as SearchResponse;
  function fixture(index: number, providerId: string, name: string): Listing {
    const item = samples.listings[index];
    return {
      ...item,
      id: providerId + ":test-" + index,
      providerId,
      providerListingId: "test-" + index,
      source: { id: providerId, name },
      attribution: undefined,
      sourceUrl: "https://example.invalid/" + providerId + "/" + index,
    };
  }
  const target = fixture(0, "ebay", "eBay");
  target.size = undefined;
  // The free flag conflicts with the fixture's $12 fee.
  target.shipping = { ...target.shipping, isFree: true };
  await page.route(api + "/listings/" + encodeURIComponent(target.id), (route) =>
    route.fulfill({ json: { listing: target } }),
  );
  const first = fixture(1, "grailed", "Grailed");
  first.size = undefined;
  const differentSize = fixture(2, "depop", "Depop");
  differentSize.size = "42";
  differentSize.title = "Balenciaga Alaska Snow Boots Black US 42";
  const japan = fixture(1, "mercari-jp", "Mercari Japan");
  japan.shipping = undefined;
  japan.size = "42 EU";
  japan.price = { amount: 45000, amountMinor: 45000, currency: "JPY", fractionDigits: 0 };
  japan.pricing = {
    original: japan.price,
    display: {
      amount: 300,
      amountMinor: 30000,
      currency: "USD",
      fractionDigits: 2,
      sourceCurrency: "JPY",
      sourceAmountMinor: 45000,
      exchangeRate: "0.0066666667",
      exchangeRateSource: "test",
      exchangeRateTimestamp: "2026-12-22T00:00:00Z",
    },
  };
  let attempts = 0;
  const externalRequests: string[] = [];
  await page.route(/^https:\/\//, (route) => {
    externalRequests.push(route.request().url());
    return route.abort();
  });
  await page.route(api + "/search?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("q") === "Balenciaga")
      return route.fulfill({ json: { ...samples, listings: [target] } });
    const next = params.get("cursor") === "more-offers";
    if (next && ++attempts === 1)
      return route.fulfill({ status: 502, json: { error: "search_unavailable" } });
    return route.fulfill({
      json: {
        ...samples,
        listings: next ? [first, japan, differentSize] : [target, first, differentSize],
        pagination: next
          ? { page: 2, pageSize: 48, hasMore: false }
          : { page: 1, pageSize: 48, hasMore: true, nextCursor: "more-offers" },
      },
    });
  });
  await page.goto("/search?q=Balenciaga");
  await expect(page.locator(".listing-card__prices").first()).toContainText("Shipping unconfirmed");
  await page.locator(".listing-card__link").first().click();
  const pricing = page.locator(".listing-detail__pricing");
  await expect(pricing).toContainText("Shipping unconfirmed");
  await expect(pricing).not.toContainText("Free");
  const panel = page.getByRole("region", { name: "Compare prices" });
  await expect(page.getByText("EU 42 (from title)", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Size EU 42 only" }).click();
  const offers = panel.locator("li");
  await expect(offers).toHaveCount(1);
  await expect(offers.first()).toContainText("Size EU 42");
  await expect(panel).not.toContainText("Depop");
  await panel.getByRole("button", { name: "Check more listings" }).click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(offers.first()).toContainText("Grailed");
  await panel.getByRole("button", { name: "Retry comparison" }).click();
  await expect(offers).toHaveCount(2);
  await expect(offers.first()).toContainText("Mercari Japan");
  await expect(offers.first()).toContainText("$300.00");
  await expect(offers.first()).toContainText("45,000");
  await expect(offers.last()).toContainText("Grailed");
  await expect(panel).toContainText("$120.00 less");
  await panel.getByRole("checkbox", { name: "Include quoted shipping" }).check();
  await expect(panel).toContainText("This listing · Shipping unconfirmed");
  await expect(offers.first()).toContainText("Grailed");
  await expect(offers.last()).toContainText("Item only");
  await expect(offers.last()).toContainText("Shipping unconfirmed");
  await expect(offers.last()).toContainText("45,000");
  await expect(panel).not.toContainText("$120.00 less");
  await expect(panel.getByRole("button", { name: "Check more listings" })).toHaveCount(0);
  expect(externalRequests.filter((url) => url.includes("mock.closetsearch.dev"))).toEqual([]);
});
