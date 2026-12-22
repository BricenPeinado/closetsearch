import { test, expect } from "@playwright/test";

test("brand search → model offers → same tagged size → another detail", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#global-search-input");
  await input.fill("Balenciaga");
  await input.press("Enter");
  await expect(page.locator(".listing-card__link")).toHaveCount(4);
  await page
    .getByRole("heading", { name: "Balenciaga Alaska Snow Boots Black EU 42", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "Description", exact: true })).toBeVisible();
  const panel = page.getByRole("region", { name: "Compare prices" });
  await expect(panel.locator("li")).toHaveCount(2);
  await expect(panel.locator("li").first()).toContainText("310");
  await panel.getByRole("button", { name: "Size 42 only" }).click();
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
