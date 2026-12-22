import { test, expect } from "@playwright/test";
import type { SearchResponse } from "@closetsearch/shared";

const api = "http://127.0.0.1:4400";

test("the search bar resolves a designer alias instead of a substring in denim", async ({
  page,
}) => {
  await page.route("https://**", (route) => route.abort());
  await page.goto("/");
  const input = page.locator("#global-search-input");
  await input.fill("IM");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=IM/);
  await expect(input).toHaveValue("IM");
  const cards = page.locator(".listing-card__link");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("Issey Miyake");
});

test("empty and duplicate-only pages wait for a manual continuation", async ({ page }) => {
  await page.route("https://**", (route) => route.abort());
  const data = (await (
    await page.request.get(api + "/search?q=Balenciaga")
  ).json()) as SearchResponse;
  const [first, second] = data.listings;
  const pages = [[], [first], [first], [second]];
  const requests: number[] = [];
  await page.route(api + "/search?**", (route) => {
    const index = Number(new URL(route.request().url()).searchParams.get("cursor") ?? 0);
    requests.push(index);
    const hasMore = index + 1 < pages.length;
    return route.fulfill({
      json: {
        ...data,
        listings: pages[index],
        pagination: {
          page: index + 1,
          pageSize: 1,
          hasMore,
          nextCursor: hasMore ? String(index + 1) : undefined,
        },
      },
    });
  });
  await page.goto("/search?q=Balenciaga");
  const more = page.getByRole("button", { name: "Load more", exact: true });
  await expect(more).toBeVisible();
  await expect(page.getByText("No results found")).toHaveCount(0);
  const before = requests.length;
  await more.click();
  const cards = page.locator(".listing-card__link");
  await expect(cards).toHaveCount(1);
  await page.locator(".infinite-scroll-sentinel").scrollIntoViewIfNeeded();
  await expect(page.getByText("No new listings on this page.", { exact: true })).toBeVisible();
  await expect(cards).toHaveCount(1);
  expect(requests.slice(before)).toEqual([1, 2]);
  await more.click();
  await expect(cards).toContainText([first.title, second.title]);
  await expect(more).toHaveCount(0);
  expect(requests.slice(before)).toEqual([1, 2, 3]);
});

test("infinite browsing deduplicates overlaps and Back preserves the second page", async ({
  page,
}) => {
  await page.route("https://**", (route) => route.abort());
  const sample = await page.request.get(api + "/search?q=Balenciaga");
  const response = (await sample.json()) as SearchResponse;
  const [one, two, three] = response.listings;
  let requests = 0;
  await page.route(api + "/search?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("q") !== "Balenciaga") return route.continue();
    const second = params.has("cursor");
    requests++;
    return route.fulfill({
      json: {
        ...response,
        listings: second ? [two, three] : [one, two],
        pagination: second
          ? { page: 2, pageSize: 2, hasMore: false }
          : { page: 1, pageSize: 2, hasMore: true, nextCursor: "fixture-page-two" },
      },
    });
  });
  await page.goto("/search?q=Balenciaga");
  const cards = page.locator(".listing-card__link");
  await cards.first().waitFor();
  await page.locator(".infinite-scroll-sentinel").scrollIntoViewIfNeeded();
  await expect(cards).toHaveCount(3);
  const before = requests;
  await cards.last().click();
  await expect(page.getByRole("heading", { level: 1, name: three.title })).toBeVisible();
  await page.goBack();
  await expect(cards).toHaveCount(3);
  await expect(cards.last()).toContainText(three.title);
  expect(requests).toBe(before);
});

test("details recheck a cached card on retry and do not revive a removed listing", async ({
  page,
}) => {
  await page.route("https://**", (route) => route.abort());
  const data = (await (
    await page.request.get(api + "/search?q=Balenciaga")
  ).json()) as SearchResponse;
  const card = data.listings[0];
  const price = { ...card.price, amount: 380, amountMinor: 38000, currency: "USD" };
  const sold = {
    ...card,
    price,
    pricing: { original: price },
    market: { status: "sold", soldPrice: undefined as typeof price | undefined },
    lifecycle: { ...card.lifecycle, status: "sold" },
  };
  let expired = false;
  let status = 503;
  await page.route(api + "/listings/" + encodeURIComponent(card.id), (route) => {
    if (status === 200)
      return route.fulfill({
        json: {
          listing: expired
            ? {
                ...card,
                freshness: {
                  status: "fresh",
                  observedAt: card.fetchedAt,
                  staleAt: "2020-01-01T00:00:00Z",
                },
              }
            : sold,
        },
      });
    const error = status === 404 ? "listing_not_found" : "unavailable";
    return route.fulfill({ status, json: { error } });
  });
  await page.goto("/search?q=Balenciaga");
  await page.evaluate((item) => {
    sessionStorage.setItem("closetsearch.listing-detail.v1." + item.id, JSON.stringify(item));
  }, card);
  await page.locator(".listing-card__link").filter({ hasText: card.title }).click();
  const retry = page.getByRole("button", { name: "Retry listing" });
  await expect(retry).toBeVisible();
  await expect(page.locator(".listing-detail__pricing")).toHaveCount(0);
  status = 200;
  await retry.click();
  await expect(page.locator(".listing-detail__pricing")).toContainText("$380.00");
  await expect(page.locator(".listing-detail__status")).toHaveText("sold");
  await expect(page.locator(".listing-detail__pricing")).toContainText(
    "final sale price is unconfirmed",
  );
  await expect(page.getByText("Estimate resale proceeds", { exact: true })).toHaveCount(0);

  sold.market.soldPrice = { ...price, amount: 325, amountMinor: 32500 };
  await page.reload();
  const pricing = page.locator(".listing-detail__pricing");
  await expect(pricing).toContainText("Confirmed sale price");
  await expect(pricing).toContainText("$325.00");
  await expect(pricing).toContainText("$380.00");
  await expect(pricing).not.toContainText("unconfirmed");

  expired = true;
  await page.reload();
  await expect(page.locator(".listing-detail__status")).toHaveText("stale");
  await expect(page.getByText(/This offer may have changed/)).toBeVisible();
  await expect(page.getByText("Estimate resale proceeds", { exact: true })).toHaveCount(0);
  const offers = page.getByRole("region", { name: "Compare prices" });
  await expect(offers.locator("li")).toHaveCount(2);
  await expect(offers).not.toContainText("less.");

  status = 404;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Listing unavailable" })).toBeVisible();
  await expect(page.locator(".listing-detail__pricing")).toHaveCount(0);
  await expect(retry).toHaveCount(0);
});

test("photo search ranks local color matches and leaves the reference file on device", async ({
  page,
}) => {
  const data = (await (
    await page.request.get(api + "/search?q=Balenciaga")
  ).json()) as SearchResponse;
  const [a, b, c, d] = data.listings;
  // One black pixel and one white pixel ensure a readable non-match precedes
  // the best matches in the original order.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC",
    "base64",
  );
  const white = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC",
    "base64",
  );
  await page.route(api + "/search?**", (route) =>
    route.fulfill({
      json: {
        ...data,
        listings: [
          { ...a, imageUrl: "https://i.ebayimg.com/blocked.png" },
          { ...b, imageUrl: "https://i.ebayimg.com/white.png" },
          { ...c, imageUrl: "https://i.ebayimg.com/black.png" },
          { ...d, imageUrl: "https://i.ebayimg.com/black.png" },
        ],
      },
    }),
  );
  const scans: string[] = [];
  await page.route(/^https:\/\//, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "fetch") scans.push(path);
    if (path !== "/black.png" && path !== "/white.png") return route.abort();
    return route.fulfill({
      body: path === "/black.png" ? png : white,
      contentType: "image/png",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.goto("/search?q=Balenciaga");
  const cards = page.locator(".listing-card__link");
  await expect(cards).toHaveCount(4);
  await expect(cards.first()).toContainText(a.title);
  await page.getByText("Search by photo", { exact: true }).click();
  const uploads: string[] = [];
  page.on("request", (r) => {
    const body = r.postDataBuffer();
    if (
      body &&
      (body.includes(png) ||
        body.includes(png.toString("base64")) ||
        body.includes("private-reference.png"))
    )
      uploads.push(r.url());
  });
  await page
    .getByLabel("Choose a reference photo")
    .setInputFiles({ name: "private-reference.png", mimeType: "image/png", buffer: png });
  await expect(page.locator('.visual-search [role="status"]')).toContainText(
    "Compared 3 of 4 photos",
  );
  await expect(cards).toContainText([c.title, d.title, b.title, a.title]);
  await expect(page.getByLabel("Choose a reference photo")).toHaveValue("");
  await cards.first().click();
  await expect(page.getByRole("heading", { level: 1, name: c.title })).toBeVisible();
  await page.goBack();
  await expect(cards).toContainText([c.title, d.title, b.title, a.title]);
  expect(scans.sort()).toEqual(["/black.png", "/blocked.png", "/white.png"]);
  await page.getByRole("button", { name: "Restore original order" }).click();
  await expect(cards).toContainText([a.title, b.title, c.title, d.title]);
  await cards.first().click();
  await expect(page.getByRole("heading", { level: 1, name: a.title })).toBeVisible();
  await page.goBack();
  await expect(cards).toContainText([a.title, b.title, c.title, d.title]);
  await expect(page.getByRole("button", { name: "Restore original order" })).toHaveCount(0);
  expect(uploads).toEqual([]);
});

test("photo search favors the same silhouette on a different background", async ({ page }) => {
  const samples = (await (
    await page.request.get(api + "/search?q=Balenciaga")
  ).json()) as SearchResponse;
  // Draw small synthetic PNGs in the browser so the real File, bitmap and
  // canvas paths are exercised without making a marketplace request.
  const [local, shirt, boot] = await page.evaluate(() => {
    function draw(shape: "boot" | "shirt", alternate = false) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 32;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = alternate ? "#808080" : "#f6f6f6";
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = "#18161e";
      if (alternate) {
        ctx.translate(29, 3);
        ctx.scale(-0.75, 0.75);
      } else ctx.translate(6, 6);
      if (shape === "boot") {
        ctx.fillRect(0, 0, 10, 20);
        ctx.fillRect(0, 14, 20, 6);
      } else {
        ctx.fillRect(0, 0, 20, 7);
        ctx.fillRect(5, 0, 10, 20);
      }
      return canvas.toDataURL().split(",")[1];
    }
    return [draw("boot"), draw("shirt"), draw("boot", true)];
  });
  const listings = samples.listings.slice(0, 2).map((item, i) => ({
    ...item,
    title: i ? "Black boot" : "Black shirt",
    imageUrl: "https://i.ebayimg.com/shape-" + i + ".png",
  }));
  await page.route(api + "/search?**", (route) =>
    route.fulfill({ json: { ...samples, listings } }),
  );
  const scans: string[] = [];
  await page.route(/^https:\/\//, (route) => {
    const request = route.request();
    const i = listings.findIndex((item) => item.imageUrl === request.url());
    if (i < 0) return route.abort();
    if (request.resourceType() === "fetch") {
      scans.push(request.method() + " " + i);
      expect(request.headers().referer).toBeUndefined();
      expect(request.postDataBuffer()).toBeNull();
    }
    return route.fulfill({
      body: Buffer.from(i ? boot : shirt, "base64"),
      contentType: "image/png",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.goto("/search?q=Balenciaga");
  const cards = page.locator(".listing-card__link");
  await expect(cards.first()).toContainText("Black shirt");
  await page.getByText("Search by photo", { exact: true }).click();
  await page.getByLabel("Choose a reference photo").setInputFiles({
    name: "reference.png",
    mimeType: "image/png",
    buffer: Buffer.from(local, "base64"),
  });
  await expect(page.locator('.visual-search [role="status"]')).toContainText(
    "Compared 2 of 2 photos",
  );
  await expect(cards.first()).toContainText("Black boot");
  expect(scans.sort()).toEqual(["GET 0", "GET 1"]);
});
