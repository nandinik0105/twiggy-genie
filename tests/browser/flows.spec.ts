import { expect, test } from "@playwright/test";

test("onboarding, checkout, tracking, memory and account switching", async ({ page }) => {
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
  await page.getByRole("button", { name: "Spicy on a budget" }).click();
  await expect(page.getByRole("textbox", { name: "Message Genie" })).toHaveValue("Find me something spicy under ₹300.");
  if (await page.getByRole("button", { name: "Open navigation" }).isVisible()) {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Explore restaurants" }).click();
  await page.getByLabel("Availability").selectOption("false");
  await page.getByRole("button", { name: "Search" }).click();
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
  await page.getByRole("button", { name: /Confirm order/ }).click();
  await expect(page.getByRole("heading", { name: /Placed|Accepted|Preparing|Out for delivery|Delivered/ })).toBeVisible();
  const previousOrderPath = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: "Delivery timeline" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel simulated order" }).click();
  await expect(page.getByRole("heading", { name: "Cancelled", exact: true })).toBeVisible();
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
