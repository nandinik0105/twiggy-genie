import { expect, test } from "@playwright/test";

test("onboarding, checkout, tracking, memory and account switching", async ({ page, isMobile }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Dinner, decided." })).toBeVisible();
  await page.getByRole("link", { name: "Try Genie" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Browser Test");
  await page.getByLabel("Email").fill(`browser-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Password").fill("a browser test password");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Delivery city").selectOption("Bengaluru");
  await page.getByLabel("Delivery address").fill("Competition test address");
  await page.getByRole("button", { name: "Continue to Genie" }).click();
  await expect(page.getByRole("heading", { name: "What sounds good, Browser?" })).toBeVisible();
  const viewport = page.viewportSize()!;
  const composer = page.getByRole("textbox", { name: "Message Genie" });
  await expect(composer).toBeInViewport();
  const openCart = page.getByRole("button", { name: /Open cart drawer/ });
  if (isMobile) {
    await openCart.click();
    const drawer = page.getByRole("dialog", { name: "Cart" });
    await expect(drawer.getByRole("heading", { name: "Genie Safety Shield" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(openCart).toBeFocused();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  await page.getByRole("button", { name: "Spicy on a budget" }).click();
  await expect(page.getByRole("textbox", { name: "Message Genie" })).toHaveValue("Find me something spicy under ₹300.");
  if (await page.getByRole("button", { name: "Open navigation" }).isVisible()) {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Explore restaurants" }).click();
  await expect(page.getByRole("heading", { name: "Explore restaurants" })).toBeVisible();
  if (isMobile) {
    const filters = page.getByRole("button", { name: "Filters", exact: true });
    await expect(page.getByLabel("Availability")).toBeHidden();
    await filters.click();
    await expect(filters).toHaveAttribute("aria-expanded", "true");
  }
  await page.getByLabel("Availability").selectOption("false");
  const search = page.getByRole("combobox", { name: "Search", exact: true });
  await search.fill("Chaat Hub 1");
  await expect(page.getByRole("option", { name: /Chaat Hub 1/ }).first()).toBeVisible();
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/explore\/R001/);
  await page.getByRole("link", { name: "Explore restaurants" }).last().click();
  await search.focus();
  await expect(page.getByRole("option", { name: "Chaat Hub 1", exact: true })).toBeVisible();
  await search.fill("Chaat Hub");
  await expect(page.getByRole("option", { name: /Chaat Hub 1/ }).first()).toBeVisible();
  const filteredRestaurants = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === "/api/restaurants" && url.searchParams.get("query") === "Chaat Hub";
  });
  await page.getByRole("button", { name: "Search" }).click();
  expect((await filteredRestaurants).ok()).toBe(true);
  await expect(page.getByRole("listbox", { name: "Search suggestions" })).toBeHidden();
  await expect(page.getByRole("link", { name: "See menu" }).first()).toBeVisible();
  await page.goto("/explore/R001");
  await expect(page.getByRole("heading", { name: "Menu", exact: true })).toBeVisible();
  const add = page.getByRole("button", { name: /^Add / }).first();
  await expect(add).toBeEnabled();
  await add.click();
  const other = await page.context().newPage();
  await other.goto("/cart");
  await expect(other.getByRole("button", { name: "Preview order" })).toBeVisible();
  await page.getByRole("link", { name: "Cart, 1 items" }).click();
  await page.getByRole("button", { name: "Preview order" }).click();
  await expect(page.getByRole("heading", { name: "Order ready to review" })).toBeVisible();
  await expect(page.getByText("Total including fees")).toBeVisible();
  await page.getByRole("button", { name: /Confirm order/ }).click();
  await expect(page.getByRole("heading", { name: /Placed|Accepted|Preparing|Out for delivery|Delivered/ })).toBeVisible();
  const previousOrderPath = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: "Delivery timeline" })).toBeVisible();
  await expect(page.locator(".delivery-steps [aria-current='step']")).toHaveCount(1);
  await page.getByRole("button", { name: "Cancel simulated order" }).click();
  await expect(page.getByRole("heading", { name: "Cancelled", exact: true })).toBeVisible();
  const bell = page.getByRole("button", { name: /Notifications, [1-9]\d* unread/ });
  await expect(bell).toBeVisible({ timeout: 12_000 });
  await bell.click();
  const notifications = page.getByRole("region", { name: "Order notifications" });
  await expect(notifications.getByRole("link", { name: "Your order was cancelled" })).toBeVisible();
  await notifications.getByRole("button", { name: "Mark all as read" }).click();
  await expect(page.getByRole("button", { name: "Notifications, 0 unread" })).toBeVisible();
  await expect(other.getByText("Your cart is empty")).toBeVisible({ timeout: 12_000 });
  await page.goto("/profile");
  const useMemory = page.getByRole("checkbox", { name: "Use completed orders for recommendations" });
  await useMemory.uncheck();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Preferences saved." })).toBeVisible();
  await page.reload();
  await expect(useMemory).not.toBeChecked();
  await page.getByRole("button", { name: "Clear memory" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Preference memory cleared." })).toBeVisible();

  if (await page.getByRole("button", { name: "Open navigation" }).isVisible()) {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(other.getByLabel("Email")).toBeVisible({ timeout: 12_000 });
  await page.goto("/signup");
  await page.getByLabel("Name", { exact: true }).fill("Second Account");
  await page.getByLabel("Email").fill(`browser-second-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Password").fill("another browser test password");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Delivery city").selectOption("Mumbai");
  await page.getByLabel("Delivery address").fill("Second test account address");
  await page.getByRole("button", { name: "Continue to Genie" }).click();
  await expect(page.getByRole("heading", { name: "What sounds good, Second?" })).toBeVisible();
  await other.goto(previousOrderPath);
  await expect(other.getByText("Order was not found.", { exact: true })).toBeVisible();
  await other.close();
});
