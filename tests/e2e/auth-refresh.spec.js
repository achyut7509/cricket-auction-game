import { test, expect } from "@playwright/test";

test("Host login persists after refresh", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Email or username" }).fill("host@123");
  await page.getByRole("textbox", { name: "Password" }).fill("host@123456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/players$/);
  await page.reload();
  await expect(page).toHaveURL(/\/admin\/players$/);
  await expect(page.getByText("Player Management", { exact: true })).toBeVisible();
});

test("Protected route redirects signed-out visitor", async ({ page }) => {
  await page.goto("/create-auction");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("Auction creation exposes custom bidding settings", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Email or username" }).fill("host@123");
  await page.getByRole("textbox", { name: "Password" }).fill("host@123456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/players$/);
  await page.goto("/create-auction");
  await expect(page.getByText("Enable custom bidding", { exact: true })).toBeVisible();
  await expect(page.getByText("Allow flexible custom amounts", { exact: true })).toBeVisible();
  await expect(page.getByText("Minimum custom bid increment", { exact: true })).toBeVisible();
});
