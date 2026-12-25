import { test, expect } from "@playwright/test";
import { APP_URL } from "./env";
import { e2eDb, resetE2EState } from "./helpers";

const availability = {
  weekday: { enabled: true, start: "09:00", end: "17:00" },
  weekend: { enabled: true, start: "10:00", end: "16:00" },
};

test("focused service handles invalid selections and collapses after switching", async ({
  browser,
}) => {
  await resetE2EState();
  const now = new Date("2026-12-01T12:00:00Z");
  const baseService = {
    currency: "CAD",
    workPhotoContentType: "image/webp",
    serviceRadiusKm: 15,
    availability,
    ratingSum: 0,
    ratingCount: 0,
    ratingAvg: 0,
    createdAt: now,
    updatedAt: now,
  };
  await e2eDb.collection("providers").doc("focus-provider").set({
    uid: "focus-provider",
    displayName: "Focus Provider",
    contactEmail: "focus@example.com",
    locale: "en",
    serviceLocation: {
      input: "123 King St W, Toronto, ON",
      formattedAddress: "123 King St W, Toronto, ON, Canada",
      lat: 43.6487,
      lng: -79.3832,
    },
    locationPrecision: "ROOFTOP",
    revision: 1,
    services: [
      {
        ...baseService,
        id: "svc-a",
        category: "cleaning",
        serviceTitle: "Home cleaning",
        description: "A careful clean for busy neighbours.",
        priceCents: 5500,
        workPhotoPath: "providers/focus-provider/work/a.webp",
      },
      {
        ...baseService,
        id: "svc-b",
        category: "gardening",
        serviceTitle: "Garden rescue",
        description: "Help for the overgrown corner and tired beds.",
        priceCents: 3500,
        workPhotoPath: "providers/focus-provider/work/b.webp",
      },
    ],
    createdAt: now,
    updatedAt: now,
  });

  const context = await browser.newContext({ locale: "en-CA" });
  const page = await context.newPage();
  await page.goto(
    `${APP_URL}/providers/focus-provider?service=svc-a&origin=M5V%202T6`,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Home cleaning" }),
  ).toBeVisible();
  await expect(page.locator(".provider-services")).toHaveCount(0);
  const details = page.locator(".provider-more-services");
  await expect(details).toBeVisible();
  await expect(details).not.toHaveAttribute("open", "");
  await details.locator("summary").click();
  const gardenCard = details.locator(".service-picker-card");
  await expect(gardenCard).toBeVisible();
  await gardenCard.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Garden rescue" }),
  ).toBeVisible();
  expect(new URL(page.url()).searchParams.get("service")).toBe("svc-b");
  expect(new URL(page.url()).searchParams.get("origin")).toBe("M5V 2T6");
  await expect(page.locator(".provider-more-services")).toBeVisible();
  await expect(page.locator(".provider-more-services")).not.toHaveAttribute(
    "open",
    "",
  );
  const homeCard = page.locator(".provider-more-services .service-picker-card");
  await expect(homeCard).toHaveCount(1);
  await expect(homeCard).toContainText("Home cleaning");

  await page.goto(
    `${APP_URL}/providers/focus-provider?service=removed-service&origin=M5V%202T6`,
  );
  await expect(page.locator(".provider-services")).toBeVisible();
  await expect(
    page.locator(".provider-services .service-picker-card"),
  ).toHaveCount(2);
  await expect(page.locator(".provider-more-services")).toHaveCount(0);
  await expect(
    page.locator(".provider-services .service-picker-card.is-selected"),
  ).toContainText("Home cleaning");
  await context.close();
});
