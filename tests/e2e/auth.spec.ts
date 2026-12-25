import { test, expect, type Page } from "@playwright/test";
import { APP_URL, E2E_PASSWORD } from "./env";
import { e2eAuth, e2eDb, resetE2EState } from "./helpers";

async function noHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test("email registration, anonymous guest limit, and re-login to publish", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  await resetE2EState();
  const email = "email.auth.e2e@example.com";
  const context = await browser.newContext({ locale: "en-CA" });
  const page = await context.newPage();

  await page.goto(
    `${APP_URL}/sign-in?next=${encodeURIComponent("/dashboard")}`,
  );
  await expect(page.locator("#auth-email")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue as guest" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/qa/desktop-sign-in.png",
    fullPage: true,
    caret: "initial",
  });
  await page
    .getByRole("button", { name: "New here? Create an account" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Create an email account" }),
  ).toBeVisible();
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(E2E_PASSWORD);
  await page.locator('.auth-email-form button[type="submit"]').click();
  await page.waitForURL("**/dashboard");
  await expect(page.locator(".auth-chip")).toHaveText("email.auth.e2e");
  expect((await e2eAuth.getUserByEmail(email)).displayName).toBe(
    "email.auth.e2e",
  );

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(`${APP_URL}/`);
  await page.goto(
    `${APP_URL}/sign-in?next=${encodeURIComponent("/dashboard")}`,
  );
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await page.waitForURL("**/dashboard");
  await expect(page.locator(".auth-chip")).toHaveText("Guest");

  await page.getByRole("button", { name: /Requests for me/ }).click();
  await expect(
    page.getByRole("heading", {
      name: "Sign in again to offer a service",
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Sign in again" }).click();
  await page.waitForURL(/\/sign-in\?next=/);
  await expect(
    page.getByRole("heading", {
      name: "Sign in again to offer a service",
    }),
  ).toBeVisible();
  await expect(page.locator("#auth-email")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue as guest" }),
  ).toHaveCount(0);

  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(E2E_PASSWORD);
  await page.locator('.auth-email-form button[type="submit"]').click();
  await page.waitForURL("**/provider/onboarding");
  await expect(page.locator("#provider-display-name")).toBeVisible();
  await expect(page.locator(".auth-chip")).toHaveText("email.auth.e2e");
  expect((await e2eDb.collection("providers").get()).empty).toBe(true);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(`${APP_URL}/`);
  await page.goto(
    `${APP_URL}/sign-in?next=${encodeURIComponent("/dashboard")}`,
  );
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill("wrong-password");
  await page.locator('.auth-email-form button[type="submit"]').click();
  await expect(page.locator('.form-error[role="alert"]')).toContainText(
    "email or password",
  );
  await context.close();

  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-CA",
  });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.goto(`${APP_URL}/sign-in`);
  await expect(mobilePage.locator("#auth-email")).toBeVisible();
  await expect(
    mobilePage.getByRole("button", { name: "Continue as guest" }),
  ).toBeVisible();
  await noHorizontalOverflow(mobilePage);
  await mobilePage.screenshot({
    path: "test-results/qa/mobile-sign-in.png",
    fullPage: true,
    caret: "initial",
  });
  await mobileContext.close();
});
