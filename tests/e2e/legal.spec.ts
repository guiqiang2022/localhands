import { test, expect } from "@playwright/test";
import { APP_URL } from "./env";

test("publishes privacy and data deletion instructions in both locales", async ({
  browser,
}) => {
  const englishContext = await browser.newContext({ locale: "en-CA" });
  const englishPage = await englishContext.newPage();
  await englishPage.goto(`${APP_URL}/privacy`);
  await expect(
    englishPage.getByRole("heading", { level: 1, name: "Privacy Policy" }),
  ).toBeVisible();
  await expect(englishPage.locator(".legal-updated time")).toHaveAttribute(
    "datetime",
    "2027-01-02",
  );
  await expect(
    englishPage.locator(".legal-contact-actions .legal-email"),
  ).toHaveAttribute("href", "mailto:guiqiang2022@gmail.com");
  await expect(
    englishPage.locator(".footer-legal-links a"),
  ).toHaveText(["Privacy Policy", "Delete your data"]);
  await expect(
    englishPage.locator("a[href='/data-deletion']"),
  ).toHaveCount(2);

  await englishPage.goto(`${APP_URL}/data-deletion`);
  await expect(
    englishPage.getByRole("heading", {
      level: 1,
      name: "Delete your LocalHands data",
    }),
  ).toBeVisible();
  await expect(
    englishPage.getByRole("heading", { name: "How to request account deletion" }),
  ).toBeVisible();
  await expect(
    englishPage.getByRole("heading", { name: "What is deleted and what is kept" }),
  ).toBeVisible();
  await expect(englishPage.getByText("within 30 days", { exact: false }).first()).toBeVisible();
  await expect(englishPage.getByText("up to 24 months", { exact: false }).first()).toBeVisible();
  await expect(englishPage.getByText("up to 90 days", { exact: false }).first()).toBeVisible();
  await expect(
    englishPage.getByRole("link", { name: "Email a deletion request" }),
  ).toHaveAttribute(
    "href",
    "mailto:guiqiang2022@gmail.com?subject=LocalHands%20data%20deletion%20request",
  );
  await expect(englishPage.getByText("LocalHands data deletion request").last()).toBeVisible();
  await englishContext.close();

  const chineseContext = await browser.newContext({
    locale: "zh-CN",
    viewport: { width: 390, height: 844 },
  });
  const chinesePage = await chineseContext.newPage();
  await chinesePage.goto(`${APP_URL}/privacy`);
  await expect(
    chinesePage.getByRole("heading", { level: 1, name: "隐私政策" }),
  ).toBeVisible();
  await expect(
    chinesePage.locator(".footer-legal-links a"),
  ).toHaveText(["隐私政策", "删除你的数据"]);
  const privacyOverflow = await chinesePage.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(privacyOverflow).toBeLessThanOrEqual(1);

  await chinesePage.goto(`${APP_URL}/data-deletion`);
  await expect(
    chinesePage.getByRole("heading", {
      level: 1,
      name: "删除你的 LocalHands 数据",
    }),
  ).toBeVisible();
  await expect(
    chinesePage.getByRole("heading", { name: "如何请求删除账号" }),
  ).toBeVisible();
  await expect(
    chinesePage.getByRole("heading", { name: "哪些数据会被删除或保留" }),
  ).toBeVisible();
  await expect(
    chinesePage.getByRole("link", { name: "发送删除请求邮件" }),
  ).toHaveAttribute(
    "href",
    "mailto:guiqiang2022@gmail.com?subject=LocalHands%20data%20deletion%20request",
  );
  await expect(
    chinesePage.getByRole("link", { name: "阅读隐私政策" }),
  ).toHaveAttribute("href", "/privacy");
  const deletionOverflow = await chinesePage.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(deletionOverflow).toBeLessThanOrEqual(1);
  await chinesePage.screenshot({
    path: "test-results/qa/mobile-data-deletion.png",
    fullPage: true,
    caret: "initial",
  });
  await chineseContext.close();
});
