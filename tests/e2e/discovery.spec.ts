import { test, expect } from "@playwright/test";
import type { SearchResponse } from "@closetsearch/shared";

const api = "http://127.0.0.1:4400";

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

test("photo search ranks local color matches and leaves the reference file on device", async ({
  page,
}) => {
  const data = (await (
    await page.request.get(api + "/search?q=Balenciaga")
  ).json()) as SearchResponse;
  const [a, b] = data.listings;
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  await page.route(api + "/search?**", (route) =>
    route.fulfill({
      json: {
        ...data,
        listings: [
          { ...a, imageUrl: "https://i.ebayimg.com/blocked.png" },
          { ...b, imageUrl: "https://i.ebayimg.com/allowed.png" },
        ],
      },
    }),
  );
  await page.route(/^https:\/\//, (route) =>
    new URL(route.request().url()).pathname === "/allowed.png"
      ? route.fulfill({
          body: png,
          contentType: "image/png",
          headers: { "access-control-allow-origin": "*" },
        })
      : route.abort(),
  );
  await page.goto("/search?q=Balenciaga");
  const cards = page.locator(".listing-card__link");
  await expect(cards).toHaveCount(2);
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
    "Compared 1 of 2 photos",
  );
  await expect(cards.first()).toContainText(b.title);
  await page.getByRole("button", { name: "Restore original order" }).click();
  await expect(cards.first()).toContainText(a.title);
  expect(uploads).toEqual([]);
});
