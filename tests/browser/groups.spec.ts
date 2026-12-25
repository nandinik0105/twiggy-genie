import { expect, test, type BrowserContext } from "@playwright/test";

async function createAccount(context: BrowserContext, name: string) {
  const email = "group-" + crypto.randomUUID() + "@example.test";
  const password = "test group password " + crypto.randomUUID();
  expect((await context.request.post("/api/auth/register", { data: { name, email, password } })).status()).toBe(201);
  expect((await context.request.patch("/api/profile", { data: {
    city: "Bengaluru", address: "Isolated group test delivery address", diet: "veg", allergens: [], budget: 4500
  } })).status()).toBe(200);
  return { email, password };
}

test("two browser accounts share a group cart and only the host can check out", async ({ page }) => {
  test.setTimeout(60_000);
  await createAccount(page.context(), "Group Host");
  const guestContext = await page.context().browser()!.newContext({
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", viewport: page.viewportSize()
  });
  try {
    const guestCredentials = await createAccount(guestContext, "Group Guest");
    expect((await guestContext.request.post("/api/auth/logout", { data: {} })).status()).toBe(204);
    await page.goto("/groups");
    await page.getByLabel("Group name").fill("Two-person dinner");
    await page.getByRole("combobox", { name: "Restaurant", exact: true }).selectOption("R001");
    await page.getByRole("button", { name: "Create group" }).click();
    await expect(page).toHaveURL(/\/groups\/[a-z0-9]+$/);
    await page.getByRole("button", { name: "Create invite link" }).click();
    const invitation = page.getByLabel("Invitation link");
    await expect(invitation).toBeVisible();
    const link = await invitation.inputValue();
    expect(new URL(link).hash).toMatch(/^#[A-Za-z0-9_-]{43}$/);

    const guest = await guestContext.newPage();
    await guest.goto(link);
    await guest.getByRole("link", { name: "Log in", exact: true }).click();
    await guest.getByLabel("Email").fill(guestCredentials.email);
    await guest.getByLabel("Password").fill(guestCredentials.password);
    await guest.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(guest).toHaveURL(/\/group-invite$/);
    await guest.getByRole("button", { name: "Join group", exact: true }).click();
    await expect(guest.getByRole("heading", { name: "Two-person dinner" })).toBeVisible();
    await expect(guest.getByRole("button", { name: "Preview group order" })).toHaveCount(0);

    const add = "Add Mysore Masala Dosa to group";
    await guest.getByRole("button", { name: add, exact: true }).first().click();
    const hostCart = page.getByRole("region", { name: "Shared cart" });
    await expect(hostCart.getByText("1 × Mysore Masala Dosa")).toBeVisible();
    await page.getByRole("button", { name: add, exact: true }).first().click();
    await expect(guest.getByRole("region", { name: "Shared cart" }).getByText("1 × Mysore Masala Dosa")).toHaveCount(2);
    await page.getByRole("button", { name: "Preview group order" }).click();
    await expect(hostCart.getByText(/Preview ready/)).toBeVisible();
    await guest.getByRole("button", { name: "Increase Mysore Masala Dosa" }).click();
    await expect(hostCart.getByText(/preview expired or changed/i)).toBeVisible();
    await page.getByRole("button", { name: "Preview group order" }).click();
    await page.getByRole("button", { name: "Confirm simulated group order" }).click();
    await expect(page.getByRole("region", { name: "Group delivery" })).toBeVisible();
    await expect(guest.getByRole("region", { name: "Group delivery" })).toBeVisible();
    await expect(guest.getByRole("button", { name: add, exact: true })).toHaveCount(0);
  } finally { await guestContext.close(); }
});
