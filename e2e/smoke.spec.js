import { test, expect } from "@playwright/test";

// Smoke suite for unauthenticated surfaces. Authenticated flows need a real
// Google session and are covered by the manual Browse-MCP verification in
// REVIEW.md; do not drive real mail sends from CI.
test("login portal renders and sign-in buttons are legible", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Linear Mail" })).toBeVisible();
  const button = page.getByRole("button", { name: "Continue with Google" });
  await expect(button).toBeVisible();
  const styles = await button.evaluate((el) => {
    const s = getComputedStyle(el);
    return { color: s.color, background: s.backgroundColor };
  });
  expect(styles.color).not.toBe(styles.background);
});

test("privacy page is readable", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: /privacy/i }).first()).toBeVisible();
  const body = page.locator("body");
  const color = await body.evaluate((el) => getComputedStyle(el).color);
  expect(color).toMatch(/rgb\(/);
});

test("unauthenticated mail API is locked down", async ({ request }) => {
  const ping = await request.get("/api/gmail/ping");
  expect([401, 307, 302]).toContain(ping.status());
  const cron = await request.get("/api/cron");
  expect(cron.status()).toBe(401);
});
