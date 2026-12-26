import { expect, test } from "@playwright/test";

test("deletes a recent conversation only after confirmation", async ({ page, isMobile }) => {
  const registration = await page.request.post("/api/auth/register", { data: {
    name: "Chat tester", email: "chat-delete-" + crypto.randomUUID() + "@example.test", password: "isolated browser password"
  } });
  expect(registration.status()).toBe(201);
  expect((await page.request.patch("/api/profile", { data: {
    city: "Bengaluru", address: "Isolated test address", diet: "veg", budget: 500
  } })).status()).toBe(200);
  const created = await page.request.post("/api/chats", { data: {} });
  expect(created.status()).toBe(201);
  const { id } = await created.json();

  const openNavigation = page.getByRole("button", { name: "Open navigation" });
  const remove = page.getByRole("button", { name: "Delete conversation: New conversation" });
  await page.goto("/genie/" + id);
  if (isMobile) await openNavigation.click();

  page.once("dialog", dialog => dialog.dismiss());
  await remove.click();
  await expect(remove).toBeVisible();
  expect((await page.request.get("/api/chats/" + id)).status()).toBe(200);

  page.once("dialog", dialog => dialog.accept());
  await remove.click();
  await expect(page).toHaveURL(/\/genie$/);
  await page.reload();
  if (isMobile) await openNavigation.click();
  await expect(remove).toHaveCount(0);
  expect((await page.request.get("/api/chats/" + id)).status()).toBe(404);
});
