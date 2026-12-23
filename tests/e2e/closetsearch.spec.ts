import { expect, test, type Page, type TestInfo } from "@playwright/test";

const apiUrl = "http://127.0.0.1:4400";
const webUrl = "http://127.0.0.1:4173";
const password = "Correct-Horse-Battery-Staple!42";
const persistenceDriver = process.env.PLAYWRIGHT_PERSISTENCE_DRIVER ?? "sqlite";

function usernameFor(testInfo: TestInfo) {
  const stableName = testInfo.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);

  return `${stableName}-${testInfo.retry}-${Date.now().toString(36)}`;
}

async function signUp(page: Page, testInfo: TestInfo) {
  const username = usernameFor(testInfo);

  await page.goto("/signup");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Tell us what you like" }),
  ).toBeVisible();

  return username;
}

test.beforeEach(async ({ context }) => {
  await context.route("https://**", (route) => route.abort("blockedbyclient"));
});

test("account action tokens stay in the URL fragment and are scrubbed after capture", async ({
  page,
}) => {
  let submittedToken: string | undefined;

  await page.route(`${apiUrl}/auth/verify-email`, async (route) => {
    submittedToken = (route.request().postDataJSON() as { token?: string }).token;
    await route.fulfill({
      contentType: "application/json",
      json: { status: "verified" },
      status: 200,
    });
  });

  await page.goto("/verify-email#token=fragment-only-token");

  await expect(page.getByRole("heading", { level: 1, name: "Verify your email" })).toBeVisible();
  await expect(page).toHaveURL(`${webUrl}/verify-email`);
  await page.getByRole("button", { name: "Verify email" }).click();

  await expect(
    page.getByText("Email verified. The one-time link has now been consumed."),
  ).toBeVisible();
  expect(submittedToken).toBe("fragment-only-token");
});

test("signed-out discovery stays useful and keeps account data protected", async ({
  page,
  request,
}) => {
  const providerResponse = await request.get(`${apiUrl}/providers/health`);
  expect(providerResponse.ok()).toBeTruthy();

  const providerHealth = (await providerResponse.json()) as {
    providerRuntimeMode: string;
    providers: Array<{
      active: boolean;
      id: string;
      providerMode: string;
    }>;
  };
  expect(providerHealth.providerRuntimeMode).toBe("mock");
  expect(
    providerHealth.providers.filter((provider) => provider.active).map((provider) => provider.id),
  ).toEqual(["mock"]);
  expect(
    providerHealth.providers.some(
      (provider) => provider.active && provider.providerMode === "real",
    ),
  ).toBe(false);

  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: "Find your next piece" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Log in" }).first()).toBeVisible();
  await expect(page.getByText("Mock fixture").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Save to likes" }).first()).toBeVisible();

  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Profile" })
    .click();
  await expect(
    page.getByRole("heading", { level: 2, name: "Profile needs an account" }),
  ).toBeVisible();
});

test("signed-in onboarding and likes persist through the API-backed UI", async ({
  page,
}, testInfo) => {
  const username = await signUp(page, testInfo);

  await page.getByLabel("Favorite brands").fill("Our Legacy, Kapital");
  await page.getByLabel("Categories").fill("jackets, knitwear");
  await page.getByLabel("Price preference").fill("$100-$500");
  await page.getByRole("button", { name: "Save preferences" }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByText(`@${username}`)).toBeVisible();

  const likeButton = page.getByRole("button", { name: "Save to likes" }).first();
  await expect(likeButton).toBeVisible();
  await likeButton.click();
  await expect(page.getByRole("button", { name: "Remove from likes" }).first()).toBeVisible();

  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Profile" })
    .click();

  await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Liked items" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove from likes" }).first()).toBeVisible();
});

test("saving a piece from its detail page survives login and reload", async ({
  page,
}, testInfo) => {
  const username = await signUp(page, testInfo);
  await page.getByLabel("Favorite brands").fill("Balenciaga");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page).toHaveURL("/");
  await page.context().clearCookies();
  await page.goto("/search?q=Balenciaga");
  const title = "Balenciaga Alaska Snow Boots Black EU 42";
  await page.getByRole("heading", { name: title, exact: true }).click();
  const detail = page.locator("article.listing-detail");
  await detail.getByRole("link", { name: "Log in to save this piece" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(detail.getByRole("heading", { level: 1 })).toHaveText(title);

  const save = detail.getByRole("button", { name: "Save to likes" });
  const remove = detail.getByRole("button", { name: "Remove from likes" });
  await expect(save).toBeEnabled();
  await page.route(`${apiUrl}/me/likes`, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await save.click();
  await expect(detail.getByRole("alert")).toContainText("Couldn’t update your likes");
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await save.click();
  await expect(remove).toBeEnabled();
  await page.reload();
  await expect(remove).toHaveAttribute("aria-pressed", "true");
  await detail.getByRole("link", { name: "View liked items in Profile" }).click();
  await page.getByRole("heading", { name: title, exact: true }).click();
  await remove.click();
  await expect(save).toBeEnabled();
  await page.reload();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("signed-in watchlists persist through create, edit, and delete", async ({
  page,
}, testInfo) => {
  await signUp(page, testInfo);

  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Profile" })
    .click();

  await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "No watchlists yet" })).toBeVisible();

  await page.locator("#watchlist-label").fill("Night jackets");
  await page.locator("#watchlist-query").fill("archive jacket");
  await page.locator("#watchlist-brand").fill("Kapital");
  await page.locator("#watchlist-category").fill("outerwear");
  await page.locator("#watchlist-listing-type").selectOption("buy_now");
  await page.locator("#watchlist-min-price").fill("100");
  await page.locator("#watchlist-max-price").fill("400");
  await page.locator("#watchlist-currency").fill("USD");
  await page.locator("#watchlist-size").fill("M");
  await page.locator("#watchlist-condition").selectOption("good");
  await page.getByRole("button", { name: "Save watchlist" }).click();

  await expect(
    page.getByText("Saved your watchlist. The production worker can now create in-app matches."),
  ).toBeVisible();

  let watchlistCard = page
    .locator("article.recent-search-card")
    .filter({ has: page.getByRole("heading", { level: 2, name: "Night jackets" }) });
  await expect(watchlistCard).toContainText("archive jacket");
  await expect(watchlistCard).toContainText("Kapital");
  await expect(watchlistCard).toContainText("Up to $400");

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();

  watchlistCard = page
    .locator("article.recent-search-card")
    .filter({ has: page.getByRole("heading", { level: 2, name: "Night jackets" }) });
  await expect(watchlistCard).toContainText("archive jacket");
  await expect(watchlistCard).toContainText("Up to $400");

  await watchlistCard.getByRole("button", { name: "Edit" }).click();
  await expect(page.locator("#watchlist-label")).toHaveValue("Night jackets");
  await page.locator("#watchlist-max-price").fill("450");
  await page.locator("label.info-chip").filter({ hasText: "Watchlist enabled" }).click();
  await expect(page.getByLabel("Watchlist enabled")).not.toBeChecked();
  await page.getByRole("button", { name: "Update watchlist" }).click();

  await expect(
    page.getByText("Updated your watchlist. The production worker will use the new criteria."),
  ).toBeVisible();
  watchlistCard = page
    .locator("article.recent-search-card")
    .filter({ has: page.getByRole("heading", { level: 2, name: "Night jackets" }) });
  await expect(watchlistCard).toContainText("Up to $450");
  await expect(watchlistCard).toContainText("Paused");

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();

  watchlistCard = page
    .locator("article.recent-search-card")
    .filter({ has: page.getByRole("heading", { level: 2, name: "Night jackets" }) });
  await expect(watchlistCard).toContainText("Up to $450");
  await expect(watchlistCard).toContainText("Paused");
  await watchlistCard.getByRole("button", { name: "Delete" }).click();

  await expect(page.getByText('Deleted watchlist "Night jackets".')).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "No watchlists yet" })).toBeVisible();
});

test("signed-in free accounts can access market research without a paid entitlement", async ({
  page,
}, testInfo) => {
  await signUp(page, testInfo);

  const sessionResponse = await page.request.get(`${apiUrl}/auth/me`);
  expect(sessionResponse.ok()).toBeTruthy();
  const session = (await sessionResponse.json()) as {
    userId: string;
  };

  const analyticsResponse = await page.request.get(`${apiUrl}/analytics/overview`);
  expect(analyticsResponse.ok()).toBeTruthy();
  const analytics = (await analyticsResponse.json()) as {
    locked: boolean;
    message: string;
    overview?: unknown;
    premiumAccess?: {
      isPremium: boolean;
      planName: string;
      userId: string;
    };
  };

  expect(analytics).toMatchObject({
    locked: false,
    premiumAccess: {
      isPremium: false,
      planName: "Free",
      userId: session.userId,
    },
  });
  expect(analytics).toHaveProperty("overview");
  await page.goto("/analytics");
  await expect(page.getByRole("heading", { level: 1, name: "Market research" })).toBeVisible();
  await expect(page.getByText("Free beta")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Under-market signals", exact: true }),
  ).toBeVisible();
});

test("a degraded provider preserves successful results and explains the partial state", async ({
  page,
}) => {
  await page.route(`${apiUrl}/feed?**`, async (route) => {
    const response = await route.fetch();
    const payload = (await response.json()) as {
      providers: unknown[];
    };

    payload.providers.push({
      failure: {
        code: "timeout",
        message: "Recorded test timeout.",
        retryable: true,
      },
      latencyMs: 5_000,
      providerId: "fixture-degraded-market",
      providerName: "Fixture Degraded Market",
      resultCount: 0,
      status: "failure",
    });

    await route.fulfill({
      response,
      json: payload,
    });
  });

  await page.goto("/");

  await expect(page.getByText("Mock fixture").first()).toBeVisible();
  await expect(
    page.getByText(
      "Partial results: Fixture Degraded Market was unavailable while loading the feed. You can retry without losing successful results.",
    ),
  ).toBeVisible();
});

test("revoked sessions surface the session-expired recovery state", async ({ page }, testInfo) => {
  await signUp(page, testInfo);
  await page.goto("/");

  const likeButton = page.getByRole("button", { name: "Save to likes" }).first();
  await expect(likeButton).toBeVisible();

  const revokeResponse = await page.request.post(`${apiUrl}/auth/logout-all`, {
    headers: {
      origin: webUrl,
    },
  });
  expect(revokeResponse.ok()).toBeTruthy();

  await likeButton.click();

  await expect(
    page.getByText(
      "Your session expired or you were signed out. Log in again to keep saving likes, searches, and watchlists.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Log in again" })).toBeVisible();
});

test("PostgreSQL account deletion removes the identity and invalidates its session", async ({
  page,
}, testInfo) => {
  test.skip(
    persistenceDriver !== "postgres",
    "The supported SQLite test path does not implement account deletion; production PostgreSQL does.",
  );

  const username = await signUp(page, testInfo);

  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Profile" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();

  await page.locator("#delete-account-username").fill(username);
  await page.getByRole("button", { name: "Permanently delete account" }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByText("Your account and its stored data were deleted.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Log in" }).first()).toBeVisible();

  const sessionResponse = await page.request.get(`${apiUrl}/auth/me`);
  expect(sessionResponse.status()).toBe(401);

  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();

  await expect(page.getByRole("alert")).toHaveText("Invalid username or password.");
  await expect(page).toHaveURL(/\/login$/);
});
