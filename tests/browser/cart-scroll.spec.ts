import { expect, test, type Locator, type Page } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CartView } from "../../server/src/commerce.js";

const restaurantId = "R001";
const menuPath = "/api/restaurants/" + restaurantId + "/menu?limit=30";
const matchesCart = (url: URL) => url.pathname === "/api/cart";

async function startAccount(page: Page, budget = 5_000) {
  expect(await page.request.post("/api/auth/register", { data: {
    name: "Cart scroll test", email: `scroll-${crypto.randomUUID()}@example.test`, password: "isolated test account password"
  } })).toBeOK();
  expect(await page.request.patch("/api/profile", { data: {
    city: "Bengaluru", diet: "veg", budget, address: "Competition test address"
  } })).toBeOK();
}

async function scrollAnchor(page: Page, button: Locator) {
  await expect(button).toBeEnabled();
  await button.evaluate(element => element.scrollIntoView({ block: "center" }));
  const entry = await button.elementHandle();
  const top = await page.evaluate(() => document.scrollingElement!.scrollTop);
  const url = page.url();
  expect(top).toBeGreaterThan(100);
  return async () => {
    expect(page.url()).toBe(url);
    expect(await entry.evaluate(element => element.isConnected)).toBe(true);
    await expect(button).toBeInViewport();
    const current = await page.evaluate(() => document.scrollingElement!.scrollTop);
    expect(Math.abs(current - top)).toBeLessThanOrEqual(3);
  };
}

async function activateDish(page: Page, button: Locator, isMobile: boolean) {
  await expect(button).toBeEnabled();
  await expect(button).toBeInViewport({ ratio: 1 });
  const rect = await button.boundingBox();
  if (!rect) throw new Error("The dish button is not visible.");
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  // Real viewport input avoids locator.click() scrolling during actionability checks.
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function editRequest(page: Page, button: Locator, isMobile: boolean) {
  const response = page.waitForResponse(result => matchesCart(new URL(result.url())) && result.request().method() === "PATCH");
  await activateDish(page, button, isMobile);
  return response;
}

test("filtered Explore results stay mounted through several additions", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1200, height: 620 });
  await startAccount(page);
  await page.goto("/explore");
  if (isMobile) await page.getByRole("button", { name: "Filters", exact: true }).click();
  const availability = page.getByLabel("Availability");
  const rating = page.getByLabel("Minimum rating");
  const search = page.getByRole("combobox", { name: "Search", exact: true });
  await availability.selectOption("true");
  await rating.fill("4");
  await search.fill("Chaat Hub 1");
  const results = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === "/api/restaurants" && url.searchParams.get("query") === "Chaat Hub 1";
  });
  await search.press("Tab");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const { restaurants } = await (await results).json();
  expect(restaurants.map((item: { restaurant_id: string }) => item.restaurant_id)).toContain(restaurantId);
  const card = page.locator(".restaurant-card").filter({ has: page.locator('a[href="/explore/R001"]') });
  const buttons = card.getByRole("button", { name: /^Add / });
  const anchor = await scrollAnchor(page, buttons.nth(1));
  const before = await page.locator(".restaurant-card h3 a").allTextContents();
  const unexpectedSearches: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/restaurants") unexpectedSearches.push(request.url());
  });
  for (const [index, button] of [buttons.nth(1), buttons.nth(2)].entries()) {
    await expect(button).toBeInViewport();
    const response = await editRequest(page, button, isMobile);
    expect(response.status()).toBe(200);
    const cart: CartView = await response.json();
    expect(cart.restaurant?.restaurant_id).toBe(restaurantId);
    expect(cart.items).toHaveLength(index + 1);
    expect(cart.total_paise).toBe(cart.items.reduce((total, item) => total + item.price_paise * item.quantity, Math.round(cart.fees * 100)));
    await expect(page.getByRole("link", { name: `Cart, ${index + 1} items` })).toHaveCount(1);
    await anchor();
  }
  const added = await buttons.nth(1).getAttribute("aria-label");
  const dishName = added!.slice("Add ".length);
  const other = await page.context().newPage();
  try {
    await other.goto(isMobile ? "/genie" : "/cart");
    if (isMobile) await other.getByRole("button", { name: /Open cart drawer/ }).click();
    const cart = other.getByRole("complementary", { name: "Live cart" });
    for (const [label, count] of [["Increase", 3], ["Decrease", 2], ["Remove", 1]] as const) {
      await cart.getByRole("button", { name: `${label} ${dishName}`, exact: true }).click();
      await expect(page.getByRole("link", { name: `Cart, ${count} items` })).toHaveCount(1, { timeout: 8_000 });
      await anchor();
    }
  } finally { await other.close(); }
  expect(unexpectedSearches).toEqual([]);
  expect(await page.locator(".restaurant-card h3 a").allTextContents()).toEqual(before);
  await expect(search).toHaveValue("Chaat Hub 1");
  await expect(availability).toHaveValue("true");
  await expect(rating).toHaveValue("4");
});

test("an Explore budget rejection keeps the dish and its error visible", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1200, height: 620 });
  await startAccount(page, 500);
  await page.goto("/explore");
  const card = page.locator(".restaurant-card").filter({ has: page.locator('a[href="/explore/R001"]') });
  const button = card.getByRole("button", { name: "Add Idli Sambar (Combo)", exact: true });
  const anchor = await scrollAnchor(page, button);
  expect((await editRequest(page, button, isMobile)).status()).toBe(200);
  await expect(button).toContainText("1");
  const rejected = await editRequest(page, button, isMobile);
  expect((await rejected.json()).code).toBe("BUDGET_EXCEEDED");
  await expect(card.getByRole("alert")).toHaveText(/exceeds the effective budget/i);
  await expect(page.getByRole("link", { name: "Cart, 1 items" })).toHaveCount(1);
  await anchor();
});

test("a menu stays in place through network failure and external MCP edits", async ({ page, isMobile }) => {
  test.setTimeout(55_000);
  await startAccount(page);
  await page.goto("/explore");
  const card = page.locator(".restaurant-card").filter({ has: page.locator('a[href="/explore/R001"]') });
  await card.getByRole("link", { name: "See menu" }).click();
  await expect(page).toHaveURL(/\/explore\/R001$/);
  const response = await page.request.get(menuPath);
  expect(response).toBeOK();
  const { restaurant } = await response.json();
  const selected = restaurant.matching_dishes[9];
  const button = page.locator(".menu-list").getByRole("button", { name: `Add ${selected.name}`, exact: true });
  const anchor = await scrollAnchor(page, button);

  await page.route(matchesCart, async route => {
    if (route.request().method() === "PATCH") await route.abort("failed");
    else await route.continue();
  });
  await activateDish(page, button, isMobile);
  const dish = page.locator(".menu-list .dish-row").filter({
    has: page.getByRole("button", { name: `Add ${selected.name}`, exact: true })
  });
  await expect(dish.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("link", { name: "Cart, 0 items" })).toHaveCount(1);
  await anchor();
  await page.unroute(matchesCart);
  expect((await editRequest(page, button, isMobile)).status()).toBe(200);
  await expect(button).toContainText("1");
  await anchor();

  const issued = await page.request.post("/api/integration/token", { data: {} });
  expect(issued).toBeOK();
  const { token } = await issued.json();
  const mcp = new Client({ name: "cart-scroll-browser-test", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL("/mcp", page.url()), {
    requestInit: { headers: { Authorization: "Bearer " + token } }
  }));
  try {
    const menuRefresh = page.waitForResponse(result => new URL(result.url()).pathname === "/api/restaurants/R001/menu");
    for (const quantity of [3, 2, 0]) {
      const changed = await mcp.callTool({ name: "update_cart", arguments: quantity ?
        { operation: "set", dish_id: selected.dish_id, quantity, ...(quantity === 3 ? { constraints: { max_budget: 4000 } } : {}) } :
        { operation: "remove", dish_id: selected.dish_id } });
      expect(changed.isError).not.toBe(true);
      await expect(page.getByRole("link", { name: `Cart, ${quantity} items` })).toHaveCount(1, { timeout: 8_000 });
      if (quantity === 3) expect((await menuRefresh).status()).toBe(200);
      await expect(button).toContainText(quantity ? String(quantity) : "Add");
      await anchor();
    }
  } finally { await mcp.close(); }
});
