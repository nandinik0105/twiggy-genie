import { expect, test } from "@playwright/test";

test("landing navigation, account onboarding and catalogue browsing", async ({ page }) => {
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
  await page.getByRole("link", { name: "See menu" }).first().click();
  await expect(page.getByRole("heading", { name: "Menu", exact: true })).toBeVisible();
  const add = page.getByRole("button", { name: /^Add / }).first();
  if (await add.isEnabled()) {
    await add.click();
    await page.getByRole("link", { name: "Cart, 1 items" }).click();
    await page.getByRole("button", { name: "Preview order" }).click();
    await page.getByRole("button", { name: /Confirm order/ }).click();
    await expect(page.getByRole("heading", { name: /Placed|Accepted|Preparing|Out for delivery|Delivered/ })).toBeVisible();
  } else {
    await expect(page.getByRole("button", { name: /^Add / }).first()).toBeDisabled();
    await page.getByRole("link", { name: "Cart, 0 items" }).click();
    await expect(page.getByText("Your cart is empty")).toBeVisible();
  }
});
