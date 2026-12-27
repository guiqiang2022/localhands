import { mkdirSync, readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import {
  APP_URL,
  BOOKER_EMAIL,
  E2E_PASSWORD,
  OTHER_BOOKER_EMAIL,
  PROVIDER_EMAIL,
} from "./env";
import {
  createE2EUser,
  e2eDb,
  getOutbox,
  nextWeekday,
  resetE2EState,
  seedPastConfirmedBooking,
  seedSecondProvider,
} from "./helpers";

test.describe.configure({ mode: "serial" });

const workSample = readFileSync("tests/fixtures/work-sample.png");

async function devSignIn(page: Page, email: string): Promise<void> {
  await expect(page.locator("#auth-email")).toBeVisible();
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(E2E_PASSWORD);
  await page.locator('.auth-email-form button[type="submit"]').click();
}

async function noHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test("auto-selects Chinese and persists a manual language switch", async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: "zh-CN" });
  const page = await context.newPage();
  await page.goto(`${APP_URL}/`);
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");
  await expect(
    page.getByRole("heading", { level: 1, name: "问问街坊。" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "切换到英文" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("heading", { level: 1, name: "Ask the block." }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("heading", { level: 1, name: "Ask the block." }),
  ).toBeVisible();
  await context.close();
});

test("complete neighbourhood booking, confirmation, notification and review journey", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  mkdirSync("test-results/qa", { recursive: true });
  await resetE2EState();

  const providerUser = await createE2EUser(
    PROVIDER_EMAIL,
    "Maya Rivera",
    E2E_PASSWORD,
  );
  const bookerUser = await createE2EUser(
    BOOKER_EMAIL,
    "Alex Booker",
    E2E_PASSWORD,
  );
  await createE2EUser(OTHER_BOOKER_EMAIL, "Jordan Lee", E2E_PASSWORD);
  const bookingDate = nextWeekday(2);

  // Provider signs in and publishes two independently configured services from one work base.
  const providerContext = await browser.newContext({ locale: "en-CA" });
  await providerContext.grantPermissions(
    ["clipboard-read", "clipboard-write"],
    { origin: APP_URL },
  );
  const providerPage = await providerContext.newPage();
  await providerPage.goto(
    `${APP_URL}/sign-in?next=${encodeURIComponent("/provider/onboarding")}`,
  );
  await devSignIn(providerPage, PROVIDER_EMAIL);
  await providerPage.waitForURL("**/provider/onboarding");
  await expect(providerPage.locator("#provider-display-name")).toBeVisible();

  await providerPage.locator("#provider-display-name").fill("Maya Rivera");
  await providerPage
    .locator("#provider-contact-email")
    .fill(PROVIDER_EMAIL);
  await providerPage
    .locator("#provider-contact-phone")
    .fill("+1 (416) 555-0177");
  await expect(
    providerPage.getByText("New booking requests are sent to this address."),
  ).toHaveCount(0);
  await providerPage
    .locator("#provider-address")
    .fill("123 King St W, Toronto, ON");

  await providerPage.locator("#service-0-category").selectOption("cleaning");
  await providerPage.locator("#service-0-title").fill("Home cleaning");
  await providerPage
    .locator("#service-0-description")
    .fill("A careful clean for busy neighbours in the neighbourhood.");
  await providerPage.locator("#service-0-price").fill("55.50");
  await providerPage.locator("#service-0-radius").fill("15");
  await providerPage.locator("#service-0-weekday-start").fill("14:00");
  await providerPage.locator("#service-0-weekday-end").fill("18:00");
  await providerPage.locator("#service-0-photo").setInputFiles({
    name: "work-cleaning.png",
    mimeType: "image/png",
    buffer: workSample,
  });

  await providerPage.locator("#provider-add-service").click();
  await expect(providerPage.locator("#service-1-title")).toBeVisible();
  await providerPage.locator("#service-1-category").selectOption("gardening");
  await providerPage.locator("#service-1-title").fill("Garden rescue");
  await providerPage
    .locator("#service-1-description")
    .fill("Help for the overgrown corner and tired beds.");
  await providerPage.locator("#service-1-price").fill("35.00");
  await providerPage.locator("#service-1-radius").fill("8");
  await providerPage.locator("#service-1-weekday-start").fill("09:00");
  await providerPage.locator("#service-1-weekday-end").fill("18:00");
  await providerPage.locator("#service-1-photo").setInputFiles({
    name: "work-garden.png",
    mimeType: "image/png",
    buffer: workSample,
  });
  await expect(providerPage.locator(".photo-preview")).toHaveCount(2);
  await providerPage.screenshot({
    path: "test-results/qa/desktop-provider-form.png",
    fullPage: true,
    caret: "initial",
  });
  await providerPage
    .getByRole("button", { name: "Publish your services" })
    .click();
  await expect(
    providerPage.getByRole("heading", {
      name: "Your services are saved.",
    }),
  ).toBeVisible();
  await expect(
    providerPage.getByRole("link", { name: "View my listing" }),
  ).toHaveAttribute("href", `/providers/${providerUser.uid}`);
  const providerShare = providerPage.locator(
    ".provider-form-stack + .provider-share-card",
  );
  await expect(providerShare).toBeVisible();
  const publicProviderUrl = `${APP_URL}/providers/${providerUser.uid}`;
  await expect(
    providerShare.getByLabel("Your public page link"),
  ).toHaveValue(publicProviderUrl);
  const facebookProviderShare = new URL(
    (await providerShare
      .getByRole("link", { name: "Share on Facebook" })
      .getAttribute("href")) ?? "",
  );
  expect(
    `${facebookProviderShare.origin}${facebookProviderShare.pathname}`,
  ).toBe("https://www.facebook.com/sharer/sharer.php");
  expect(facebookProviderShare.searchParams.get("u")).toBe(publicProviderUrl);
  const whatsappProviderShare = new URL(
    (await providerShare
      .getByRole("link", { name: "Share on WhatsApp" })
      .getAttribute("href")) ?? "",
  );
  expect(whatsappProviderShare.searchParams.get("text")).toBe(
    `Find my services on LocalHands ${publicProviderUrl}`,
  );
  const xProviderShare = new URL(
    (await providerShare
      .getByRole("link", { name: "Share on X" })
      .getAttribute("href")) ?? "",
  );
  expect(xProviderShare.searchParams.get("url")).toBe(publicProviderUrl);
  expect(xProviderShare.searchParams.get("text")).toBe(
    "Find my services on LocalHands",
  );
  await providerShare.getByRole("button", { name: "Copy link" }).click();
  await expect(providerShare.getByRole("status")).toHaveText("Link copied");
  expect(await providerPage.evaluate(() => navigator.clipboard.readText())).toBe(
    publicProviderUrl,
  );
  const providerData = (
    await e2eDb.collection("providers").doc(providerUser.uid).get()
  ).data();
  const providerServices = providerData?.services as Array<{
    id: string;
    serviceTitle: string;
    workPhotoPath: string;
  }>;
  expect(providerServices).toHaveLength(2);
  const cleaningService = providerServices.find(
    (service) => service.serviceTitle === "Home cleaning",
  )!;
  const gardenService = providerServices.find(
    (service) => service.serviceTitle === "Garden rescue",
  )!;
  const cleaningServiceId = cleaningService.id;
  const gardenServiceId = gardenService.id;
  expect(cleaningServiceId).not.toBe(gardenServiceId);
  const workPhotoPath = cleaningService.workPhotoPath;
  expect(workPhotoPath).toMatch(
    new RegExp(`^providers/${providerUser.uid}/work/.+\\.webp$`),
  );

  // A guest searches from a postal code, reads the result, and opens the listing.
  const bookerContext = await browser.newContext({ locale: "en-CA" });
  const bookerPage = await bookerContext.newPage();
  await bookerPage.goto(`${APP_URL}/`);
  await expect(
    bookerPage.getByRole("heading", { level: 1, name: "Ask the block." }),
  ).toBeVisible();
  await bookerPage.screenshot({
    path: "test-results/qa/desktop-home.png",
    fullPage: true,
    caret: "initial",
  });
  await bookerPage
    .getByLabel("Postal code or home address")
    .fill("M5V 2T6");
  await bookerPage.getByLabel("Search within").fill("10");
  await bookerPage.getByLabel("Service keyword").fill("cleaning");
  await bookerPage.getByRole("button", { name: "Search nearby" }).click();
  await bookerPage.waitForURL(/\/search\?/);
  await expect(
    bookerPage.getByRole("heading", {
      name: "1 service within your search",
    }),
  ).toBeVisible();
  const resultCard = bookerPage.locator(".result-card");
  await expect(resultCard).toHaveCount(1);
  await expect(resultCard).toContainText("Home cleaning");
  await expect(resultCard).toContainText("Maya Rivera");
  await expect(resultCard).toContainText("55.50");
  await expect(resultCard).toContainText("1.1 km");
  await expect(resultCard).toContainText("No reviews yet");
  await bookerPage.screenshot({
    path: "test-results/qa/desktop-search-results.png",
    fullPage: true,
    caret: "initial",
  });
  await resultCard.locator(".result-title a").click();
  await bookerPage.waitForURL(
    new RegExp(`/providers/${providerUser.uid}\\?service=`),
  );
  expect(new URL(bookerPage.url()).searchParams.get("service")).toBe(
    cleaningServiceId,
  );
  await expect(
    bookerPage.getByRole("heading", { level: 1, name: "Home cleaning" }),
  ).toBeVisible();
  await expect(bookerPage.locator(".provider-services")).toHaveCount(0);
  await expect(bookerPage.locator(".provider-hero .provider-description")).toContainText(
    "A careful clean for busy neighbours in the neighbourhood.",
  );
  await expect(bookerPage.locator(".provider-hero img")).toBeVisible();
  const moreServices = bookerPage.locator(".provider-more-services");
  await expect(moreServices).toBeVisible();
  await expect(moreServices).not.toHaveAttribute("open", "");
  const otherServiceCard = moreServices.locator(".service-picker-card");
  await expect(otherServiceCard).toHaveCount(1);
  await expect(otherServiceCard).not.toBeVisible();
  await moreServices.locator("summary").click();
  await expect(moreServices).toHaveAttribute("open", "");
  await expect(otherServiceCard).toBeVisible();
  await expect(otherServiceCard).toContainText("Garden rescue");
  await expect(otherServiceCard).toContainText(
    "Help for the overgrown corner and tired beds.",
  );
  await expect(otherServiceCard.locator("img")).toBeVisible();
  await moreServices.locator("summary").click();
  await expect(moreServices).not.toHaveAttribute("open", "");
  await expect(otherServiceCard).not.toBeVisible();
  await expect(
    bookerPage.getByText("Serves neighbours within 15 km"),
  ).toBeVisible();

  // The afternoon-only weekday window means this date exposes only afternoon.
  await expect(bookerPage.locator(".calendar-grid")).toBeVisible();
  const dateCell = bookerPage.locator(`[data-date="${bookingDate}"]`);
  await expect(dateCell).toBeVisible();
  await expect(dateCell.locator(".calendar-period-available")).toHaveCount(1);
  await expect(dateCell).toContainText("Afternoon");
  await expect(dateCell).not.toContainText("Morning");
  await bookerPage.screenshot({
    path: "test-results/qa/desktop-provider-calendar.png",
    fullPage: true,
    caret: "initial",
  });
  await dateCell.locator(".calendar-period-available").click();
  await expect(bookerPage.locator(".calendar-selected-text")).toContainText(
    "Afternoon",
  );
  await bookerPage
    .getByRole("link", { name: "Continue to booking" })
    .click();
  await bookerPage.waitForURL(/\/book\?/);

  // Booking requires sign-in; the next parameter returns to this exact slot.
  await expect(
    bookerPage.getByRole("heading", {
      name: "Sign in to request this slot",
    }),
  ).toBeVisible();
  await bookerPage
    .getByRole("link", { name: "Sign in to continue" })
    .click();
  await expect(bookerPage.locator(".auth-provider-button")).toHaveCount(2);
  await expect(
    bookerPage.getByRole("button", { name: "Continue with Facebook" }),
  ).toBeVisible();
  await expect(bookerPage.locator(".auth-lead")).toContainText("Facebook");
  await expect(
    bookerPage.getByRole("button", { name: /Apple/ }),
  ).toHaveCount(0);
  await devSignIn(bookerPage, BOOKER_EMAIL);
  await expect(bookerPage.locator("#booking-name")).toBeVisible();
  await expect(bookerPage.locator(".booking-summary h2")).toHaveText(
    "Home cleaning",
  );
  await expect(bookerPage.locator("#booking-name")).toHaveValue("Alex Booker");
  await expect(bookerPage.locator("#booking-email")).toHaveValue(
    BOOKER_EMAIL,
  );
  await bookerPage.locator("#booking-phone").fill("+1 (416) 555-0100");
  await bookerPage
    .locator("#booking-address")
    .fill("123 King St W, Toronto, ON");
  await bookerPage.locator("#booking-door").fill("Unit 7");
  await bookerPage.locator("#booking-note").fill("Please ring the bell.");
  await bookerPage.locator("#booking-photo").setInputFiles({
    name: "roof-before.png",
    mimeType: "image/png",
    buffer: workSample,
  });
  await expect(
    bookerPage.getByAltText("Selected work-object photo"),
  ).toBeVisible();
  await bookerPage
    .getByRole("button", { name: "Request this booking" })
    .click();
  await expect(
    bookerPage.getByRole("heading", {
      name: "Request sent. Your slot is held.",
    }),
  ).toBeVisible();
  const bookingReference = await bookerPage
    .locator(".booking-reference")
    .innerText();
  const bookingId = bookingReference.split(/[:：]/).pop()!.trim();
  expect(bookingId).toBeTruthy();
  const bookingData = (
    await e2eDb.collection("bookings").doc(bookingId).get()
  ).data();
  expect(bookingData?.photoPath).toMatch(
    new RegExp(`^bookings/${bookingId}/[0-9a-f-]+\\.webp$`),
  );
  expect(bookingData?.photoContentType).toBe("image/webp");
  const bookingPhotoPath = String(bookingData?.photoPath);
  expect(
    (await fetch(`${APP_URL}/api/images/${bookingPhotoPath}`)).status,
  ).toBe(404);

  // Provider email arrives in the local outbox with the booker's private contact details.
  await expect
    .poll(async () => (await getOutbox(bookingId)).map((mail) => mail.kind), {
      timeout: 30_000,
    })
    .toContain("booking-created");
  const createdMail = (await getOutbox(bookingId)).find(
    (mail) => mail.kind === "booking-created",
  );
  expect(createdMail?.to).toBe(PROVIDER_EMAIL);
  for (const content of [createdMail?.text ?? "", createdMail?.html ?? ""]) {
    expect(content).toContain("Alex Booker");
    expect(content).toContain("+1 (416) 555-0100");
    expect(content).toContain("Unit 7");
    expect(content).toContain("123 King St W, Toronto, ON");
    expect(content).toContain("Home cleaning");
    expect(content).toContain("paid directly");
    expect(content).toContain("Work-object photo");
    expect(content).toContain("Attached — view it in your dashboard.");
  }
  expect(createdMail?.html).not.toContain("Please ring the bell.");

  // The provider sees the request and its contact information, then confirms an arrival time.
  await providerPage.goto(`${APP_URL}/dashboard?view=provider`);
  await expect(
    providerPage.getByRole("heading", {
      level: 1,
      name: "Your bookings",
    }),
  ).toBeVisible();
  await expect(
    providerPage.getByRole("button", { name: /Requests for me/ }),
  ).toBeVisible();
  await expect(providerPage.locator(".provider-share-card")).toHaveCount(0);
  const providerCard = providerPage.locator(".booking-card").first();
  await expect(providerCard).toBeVisible();
  await expect(providerCard).toContainText("Alex Booker");
  await expect(providerCard).toContainText("+1 (416) 555-0100");
  await expect(providerCard).toContainText("Unit 7");
  await expect(providerCard).toContainText("123 King St W, Toronto, ON");
  await expect(providerCard).toContainText("Please ring the bell.");
  await expect(providerCard.locator(".booking-photo")).toBeVisible();
  await expect(providerCard.locator(".booking-photo-block")).toContainText(
    "Work-object photo",
  );
  await expect
    .poll(() =>
      providerCard
        .locator(".booking-photo")
        .evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await providerPage.screenshot({
    path: "test-results/qa/desktop-provider-dashboard.png",
    fullPage: true,
    caret: "initial",
  });
  await providerCard
    .locator('select[name="arrivalTime"]')
    .selectOption("14:30");
  await providerPage
    .getByRole("button", { name: "Confirm arrival" })
    .click();
  await expect(providerCard.locator(".status-badge")).toHaveText("Confirmed");
  await expect(
    providerCard.getByRole("button", { name: "Confirm arrival" }),
  ).toHaveCount(0);

  await expect
    .poll(async () => (await getOutbox(bookingId)).map((mail) => mail.kind), {
      timeout: 30_000,
    })
    .toContain("booking-confirmed");
  const confirmedMail = (await getOutbox(bookingId)).find(
    (mail) => mail.kind === "booking-confirmed",
  );
  expect(confirmedMail?.to).toBe(BOOKER_EMAIL);
  for (const content of [confirmedMail?.text ?? "", confirmedMail?.html ?? ""]) {
    expect(content).toContain("14:30");
    expect(content).toContain("Maya Rivera");
    expect(content).toContain("Home cleaning");
    expect(content).toContain("paid directly");
    expect(content).not.toContain("Unit 7");
    expect(content).not.toContain("+1 (416) 555-0100");
  }

  // The other service has its own morning offer, but the booked afternoon is provider-wide.
  const gardenView = await browser.newPage({ locale: "en-CA" });
  await gardenView.goto(
    `${APP_URL}/providers/${providerUser.uid}?service=${gardenServiceId}`,
  );
  await expect(
    gardenView.getByRole("heading", { level: 1, name: "Garden rescue" }),
  ).toBeVisible();
  await expect(gardenView.locator(".calendar-grid")).toBeVisible();
  const blockedGardenCell = gardenView.locator(
    `[data-date="${bookingDate}"]`,
  );
  await expect(
    blockedGardenCell.locator(".calendar-period-booked"),
  ).toHaveCount(1);
  await expect(
    blockedGardenCell.locator(".calendar-period-booked"),
  ).toContainText("Booked");
  await expect(
    blockedGardenCell.locator(".calendar-period-available"),
  ).toHaveCount(1);
  await expect(blockedGardenCell).toContainText("Morning");
  await gardenView.close();

  // The booker sees the confirmed arrival time in their dashboard.
  await bookerPage.getByRole("link", { name: "View my bookings" }).click();
  await bookerPage.waitForURL("**/dashboard?view=booker");
  await expect(
    bookerPage.getByRole("button", { name: /Requests for me/ }),
  ).toHaveCount(0);
  await expect(bookerPage.locator(".provider-share-card")).toHaveCount(0);
  await expect(
    bookerPage.getByRole("heading", {
      level: 1,
      name: "Your bookings",
    }),
  ).toBeVisible();
  const bookerCard = bookerPage.locator(".booking-card").first();
  await expect(bookerCard.locator(".status-badge")).toHaveText("Confirmed");
  await expect(bookerCard).toContainText("14:30");
  await expect(bookerCard).toContainText("Maya Rivera");
  await expect(bookerCard.locator(".booking-photo")).toBeVisible();
  const providerContact = bookerCard.locator(".provider-contact-block");
  await expect(providerContact).toContainText("Maya Rivera");
  await expect(
    providerContact.getByRole("link", { name: PROVIDER_EMAIL }),
  ).toHaveAttribute("href", `mailto:${PROVIDER_EMAIL}`);
  await expect(
    providerContact.getByRole("link", { name: "+1 (416) 555-0177" }),
  ).toHaveAttribute("href", "tel:+14165550177");

  // A second booker cannot claim the locked slot via another service of the same provider.
  const otherContext = await browser.newContext({ locale: "en-CA" });
  const otherPage = await otherContext.newPage();
  const bookPath = `/providers/${providerUser.uid}/book?serviceId=${gardenServiceId}&date=${bookingDate}&period=afternoon&origin=${encodeURIComponent("M5V 2T6")}`;
  await otherPage.goto(
    `${APP_URL}/sign-in?next=${encodeURIComponent(bookPath)}`,
  );
  await devSignIn(otherPage, OTHER_BOOKER_EMAIL);
  await expect(otherPage.locator(".booking-summary h2")).toHaveText(
    "Garden rescue",
  );
  await expect(otherPage.locator("#booking-name")).toHaveValue("Jordan Lee");
  await otherPage.locator("#booking-phone").fill("+1 (416) 555-0199");
  await otherPage.locator("#booking-door").fill("Suite 9");
  await otherPage
    .getByRole("button", { name: "Request this booking" })
    .click();
  await expect(otherPage.locator('.form-error[role="alert"]')).toContainText(
    "just booked",
  );
  await otherContext.close();

  // The same booker cannot hold a second provider at the same date and period.
  await seedSecondProvider("second-provider-e2e", workPhotoPath);
  await bookerPage.goto(
    `${APP_URL}/providers/second-provider-e2e/book?serviceId=svc-shelf&date=${bookingDate}&period=afternoon&origin=${encodeURIComponent("M5V 2T6")}`,
  );
  await expect(bookerPage.locator("#booking-name")).toHaveValue("Alex Booker");
  await bookerPage.locator("#booking-phone").fill("+1 (416) 555-0100");
  await bookerPage.locator("#booking-door").fill("Unit 7");
  await bookerPage
    .getByRole("button", { name: "Request this booking" })
    .click();
  await expect(bookerPage.locator('.form-error[role="alert"]')).toContainText(
    "already have a booking",
  );

  // The booker can move a confirmed booking to another available slot.
  await bookerPage.goto(`${APP_URL}/dashboard?view=booker`);
  const rescheduledCard = bookerPage
    .locator(".booking-card")
    .filter({ hasText: bookingId });
  await expect(rescheduledCard.locator(".status-badge")).toHaveText("Confirmed");
  await rescheduledCard
    .getByRole("button", { name: "Change date or time" })
    .click();
  const reschedulePanel = rescheduledCard.locator(
    ".booking-reschedule-panel",
  );
  await expect(reschedulePanel.locator(".calendar-grid")).toBeVisible();
  const rescheduledDate = nextWeekday(3);
  expect(rescheduledDate).not.toBe(bookingDate);
  let rescheduleSelected = false;
  for (let attempt = 0; attempt < 4 && !rescheduleSelected; attempt += 1) {
    const available = reschedulePanel.locator(
      `[data-date="${rescheduledDate}"] .calendar-period-available`,
    );
    if ((await available.count()) > 0) {
      await available.first().click();
      rescheduleSelected = true;
      break;
    }
    const heading = reschedulePanel.locator(".calendar-head h3");
    const month = await heading.innerText();
    await reschedulePanel
      .getByRole("button", { name: "Next month" })
      .click();
    await expect(heading).not.toHaveText(month);
  }
  expect(rescheduleSelected).toBe(true);
  await reschedulePanel
    .getByRole("button", { name: "Move booking to this time" })
    .click();
  await expect(
    rescheduledCard.locator(".status-badge"),
  ).toHaveText("Waiting for confirmation");
  await expect(reschedulePanel).toHaveCount(0);
  await expect(rescheduledCard.locator(".provider-contact-block")).toHaveCount(0);
  const rescheduledData = (
    await e2eDb.collection("bookings").doc(bookingId).get()
  ).data();
  expect(rescheduledData).toMatchObject({
    date: rescheduledDate,
    period: "afternoon",
    status: "pending",
    arrivalTime: null,
  });
  expect(
    (await e2eDb.collection("slotLocks").doc(`${providerUser.uid}__${bookingDate}__afternoon`).get()).exists,
  ).toBe(false);
  expect(
    (await e2eDb.collection("slotLocks").doc(`${providerUser.uid}__${rescheduledDate}__afternoon`).get()).data()?.bookingId,
  ).toBe(bookingId);
  await expect
    .poll(async () => (await getOutbox(bookingId)).map((mail) => mail.kind), {
      timeout: 30_000,
    })
    .toContain("booking-rescheduled");
  const rescheduledMail = (await getOutbox(bookingId)).find(
    (mail) => mail.kind === "booking-rescheduled",
  );
  expect(rescheduledMail?.to).toBe(PROVIDER_EMAIL);
  expect(rescheduledMail?.text).toContain("Home cleaning");
  expect(rescheduledMail?.text).toContain("Alex Booker");
  expect(rescheduledMail?.text).toContain("previously confirmed");

  // The provider reviews the new time and confirms it again.
  await providerPage.goto(`${APP_URL}/dashboard?view=provider`);
  const rescheduledProviderCard = providerPage.locator(".booking-card").first();
  await expect(
    rescheduledProviderCard.locator(".status-badge"),
  ).toHaveText("Waiting for your confirmation");
  const newArrival = rescheduledProviderCard.locator(
    'select[name="arrivalTime"]',
  );
  const newArrivalValue = await newArrival.locator("option").first().getAttribute("value");
  await newArrival.selectOption(newArrivalValue!);
  await rescheduledProviderCard
    .getByRole("button", { name: "Confirm arrival" })
    .click();
  await expect(
    rescheduledProviderCard.locator(".status-badge"),
  ).toHaveText("Confirmed");
  await expect
    .poll(
      async () =>
        (await getOutbox(bookingId)).filter(
          (mail) => mail.kind === "booking-confirmed",
        ).length,
      { timeout: 30_000 },
    )
    .toBe(2);

  // Cancelling a confirmed booking requires an explicit second confirmation.
  await bookerPage.goto(`${APP_URL}/dashboard?view=booker`);
  const cancellableCard = bookerPage
    .locator(".booking-card")
    .filter({ hasText: bookingId });
  await expect(cancellableCard.locator(".status-badge")).toHaveText("Confirmed");
  await expect(
    cancellableCard.locator(".provider-contact-block"),
  ).toContainText(PROVIDER_EMAIL);
  const cancelTrigger = cancellableCard.getByRole("button", {
    name: "Cancel booking",
    exact: true,
  });
  await cancelTrigger.focus();
  await bookerPage.keyboard.press("Enter");
  const cancelConfirmation = cancellableCard.locator(".cancel-confirmation");
  await expect(cancelConfirmation).toContainText("This can't be undone");
  await expect(cancelConfirmation).toHaveAttribute("role", "alertdialog");
  await expect(cancelConfirmation).toHaveAttribute(
    "aria-labelledby",
    `cancel-title-${bookingId}`,
  );
  await expect(cancelTrigger).toHaveAttribute("aria-expanded", "true");
  const keepBooking = cancellableCard.getByRole("button", {
    name: "Keep booking",
  });
  await expect(keepBooking).toBeFocused();
  await keepBooking.press("Enter");
  await expect(cancellableCard.locator(".cancel-confirmation")).toHaveCount(0);
  await expect(cancelTrigger).toHaveAttribute("aria-expanded", "false");
  await expect(cancelTrigger).toBeFocused();
  await expect(cancellableCard.locator(".status-badge")).toHaveText("Confirmed");
  expect(
    (await getOutbox(bookingId)).some(
      (mail) => mail.kind === "booking-cancelled",
    ),
  ).toBe(false);
  await cancelTrigger.click();
  await cancellableCard
    .getByRole("button", { name: "Yes, cancel booking" })
    .click();
  await expect(cancellableCard.locator(".status-badge")).toHaveText("Cancelled");
  await expect(cancellableCard.locator(".provider-contact-block")).toHaveCount(0);
  expect(
    (await e2eDb.collection("bookings").doc(bookingId).get()).data(),
  ).toMatchObject({
    status: "cancelled",
    arrivalTime: null,
    date: rescheduledDate,
    period: "afternoon",
  });
  expect(
    (await e2eDb.collection("slotLocks").doc(`${providerUser.uid}__${rescheduledDate}__afternoon`).get()).exists,
  ).toBe(false);
  expect(
    (await e2eDb.collection("bookerLocks").doc(`${bookerUser.uid}__${rescheduledDate}__afternoon`).get()).exists,
  ).toBe(false);
  await expect
    .poll(async () => (await getOutbox(bookingId)).map((mail) => mail.kind), {
      timeout: 30_000,
    })
    .toContain("booking-cancelled");
  const cancelledMail = (await getOutbox(bookingId)).find(
    (mail) => mail.kind === "booking-cancelled",
  );
  expect(cancelledMail?.to).toBe(PROVIDER_EMAIL);
  expect(cancelledMail?.text).toContain("Home cleaning");
  expect(cancelledMail?.text).toContain("Alex Booker");
  expect(cancelledMail?.text).toContain("released");

  // A past confirmed booking is reviewable: choose a star rating, text, and one photo.
  const pastBookingId = await seedPastConfirmedBooking({
    providerId: providerUser.uid,
    serviceId: cleaningServiceId,
    photoPath: bookingPhotoPath,
    photoContentType: String(bookingData?.photoContentType),
    bookerId: bookerUser.uid,
    bookerEmail: BOOKER_EMAIL,
    bookerName: "Alex Booker",
  });
  await bookerPage.goto(`${APP_URL}/dashboard?view=booker`);
  const pastCard = bookerPage
    .locator(".booking-card")
    .filter({ hasText: pastBookingId });
  await expect(pastCard).toBeVisible();
  await pastCard.locator("summary").click();
  const pastRating = pastCard.locator(
    `input[name="rating-${pastBookingId}"][value="5"]`,
  );
  await pastRating.scrollIntoViewIfNeeded();
  await pastRating.check({ force: true });
  await pastCard
    .locator(`#review-comment-${pastBookingId}`)
    .fill("Wonderful help and a spotless kitchen.");
  await pastCard.locator('input[type="file"][name="photos"]').setInputFiles({
    name: "review.png",
    mimeType: "image/png",
    buffer: workSample,
  });
  await expect(pastCard.getByAltText("Selected result photo")).toBeVisible();
  const facebookShare = pastCard.getByRole("checkbox", {
    name: "Also share my review on Facebook",
  });
  await expect(facebookShare).toBeChecked();
  await bookerContext.route(
    /^https:\/\/www\.facebook\.com\/sharer\/sharer\.php\?/,
    (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<p>Facebook share dialog stub</p>",
      }),
  );
  const sharePopupPromise = bookerPage.waitForEvent("popup");
  await pastCard
    .getByRole("button", { name: "Submit review" })
    .click();
  const sharePopup = await sharePopupPromise;
  await sharePopup.waitForURL(
    /^https:\/\/www\.facebook\.com\/sharer\/sharer\.php\?/,
  );
  expect(new URL(sharePopup.url()).searchParams.get("u")).toBe(
    `${APP_URL}/providers/${providerUser.uid}?service=${cleaningServiceId}#reviews`,
  );
  expect(await sharePopup.evaluate(() => window.name)).toBe("");
  await sharePopup.close();
  await expect(pastCard.locator("summary")).toHaveCount(0);
  await expect(
    pastCard.getByText("You've reviewed this service.").first(),
  ).toBeVisible();

  const review = await e2eDb.collection("reviews").doc(pastBookingId).get();
  expect(review.data()?.rating).toBe(5);
  expect(review.data()?.comment).toBe(
    "Wonderful help and a spotless kitchen.",
  );
  expect(review.data()?.photoPaths).toHaveLength(1);
  expect(String(review.data()?.beforePhotoPath)).toMatch(
    new RegExp(`^reviews/${pastBookingId}/[0-9a-f-]+\\.webp$`),
  );

  const reviewPage = await browser.newPage({ locale: "en-CA" });
  await reviewPage.goto(
    `${APP_URL}/providers/${providerUser.uid}?service=${cleaningServiceId}`,
  );
  await expect(
    reviewPage.getByText("Wonderful help and a spotless kitchen."),
  ).toBeVisible();
  await expect(
    reviewPage.locator(".provider-services .service-picker-card"),
  ).toHaveCount(2);
  await expect(reviewPage.locator(".review-comparison img")).toHaveCount(2);
  await expect(
    reviewPage.locator(".review-comparison figcaption"),
  ).toHaveText(["Before", "After"]);
  for (const image of await reviewPage.locator(".review-comparison img").all()) {
    await expect
      .poll(() =>
        image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
  }
  await reviewPage.screenshot({
    path: "test-results/qa/desktop-review-comparison.png",
    fullPage: true,
    caret: "initial",
  });
  await expect(
    reviewPage.locator(".provider-facts .star-rating"),
  ).toContainText("5.0");
  await reviewPage.goto(
    `${APP_URL}/providers/${providerUser.uid}?service=${gardenServiceId}`,
  );
  await expect(
    reviewPage.getByRole("heading", { level: 1, name: "Garden rescue" }),
  ).toBeVisible();
  await expect(
    reviewPage.locator(".provider-facts .star-rating"),
  ).toContainText("No reviews yet");
  await expect(
    reviewPage.getByText("Wonderful help and a spotless kitchen."),
  ).toHaveCount(0);
  await reviewPage.goto(
    `${APP_URL}/search?address=M5V%202T6&radiusKm=10&q=Home%20cleaning`,
  );
  await expect(reviewPage.locator(".result-card")).toHaveCount(1);
  await expect(
    reviewPage.locator(".result-card .star-rating"),
  ).toContainText("5.0");
  await expect(
    reviewPage.locator(".result-card .star-rating"),
  ).toContainText("(1)");
  await reviewPage.goto(
    `${APP_URL}/search?address=M5V%202T6&radiusKm=10&q=Garden%20rescue`,
  );
  await expect(reviewPage.locator(".result-card")).toHaveCount(1);
  await expect(
    reviewPage.locator(".result-card .star-rating"),
  ).toContainText("No reviews yet");
  await reviewPage.screenshot({
    path: "test-results/qa/desktop-search-rated.png",
    fullPage: true,
    caret: "initial",
  });
  await reviewPage.close();

  // A narrow viewport should not overflow on the main public surfaces.
  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-CA",
  });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.goto(`${APP_URL}/`);
  await expect(
    mobilePage.getByRole("heading", { level: 1, name: "Ask the block." }),
  ).toBeVisible();
  await noHorizontalOverflow(mobilePage);
  await mobilePage.screenshot({
    path: "test-results/qa/mobile-home.png",
    fullPage: true,
    caret: "initial",
  });
  await mobilePage.goto(
    `${APP_URL}/search?address=M5V%202T6&radiusKm=10&q=Home%20cleaning`,
  );
  await expect(mobilePage.locator(".result-card")).toHaveCount(1);
  await noHorizontalOverflow(mobilePage);
  await mobilePage.screenshot({
    path: "test-results/qa/mobile-search.png",
    fullPage: true,
    caret: "initial",
  });
  await mobilePage.goto(`${APP_URL}/providers/${providerUser.uid}`);
  await expect(
    mobilePage.locator(".provider-services .service-picker-card"),
  ).toHaveCount(2);
  await expect(mobilePage.locator(".calendar-grid")).toBeVisible();
  await noHorizontalOverflow(mobilePage);
  await mobilePage.screenshot({
    path: "test-results/qa/mobile-provider-calendar.png",
    fullPage: true,
    caret: "initial",
  });
  await mobilePage.goto(
    `${APP_URL}/providers/${providerUser.uid}?service=${gardenServiceId}&origin=M5V%202T6`,
  );
  await expect(
    mobilePage.getByRole("heading", { level: 1, name: "Garden rescue" }),
  ).toBeVisible();
  await expect(mobilePage.locator(".provider-services")).toHaveCount(0);
  await expect(mobilePage.locator(".provider-more-services")).toBeVisible();
  await expect(mobilePage.locator(".calendar-grid")).toBeVisible();
  await noHorizontalOverflow(mobilePage);
  await mobilePage.screenshot({
    path: "test-results/qa/mobile-provider-search-focus.png",
    fullPage: true,
    caret: "initial",
  });
  await mobilePage.goto(
    `${APP_URL}/sign-in?next=${encodeURIComponent("/dashboard?view=booker")}`,
  );
  await devSignIn(mobilePage, BOOKER_EMAIL);
  await expect(mobilePage.locator(".booking-card").first()).toBeVisible();
  await noHorizontalOverflow(mobilePage);
  await mobilePage.screenshot({
    path: "test-results/qa/mobile-dashboard.png",
    fullPage: true,
    caret: "initial",
  });
  await mobileContext.close();

  const mobileProviderContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "en-CA",
  });
  const mobileProviderPage = await mobileProviderContext.newPage();
  await mobileProviderPage.goto(
    `${APP_URL}/sign-in?next=${encodeURIComponent("/provider/onboarding")}`,
  );
  await devSignIn(mobileProviderPage, PROVIDER_EMAIL);
  await expect(
    mobileProviderPage.locator("#provider-display-name"),
  ).toBeVisible();
  await expect(mobileProviderPage.locator(".service-editor")).toHaveCount(2);
  await noHorizontalOverflow(mobileProviderPage);
  await mobileProviderPage.screenshot({
    path: "test-results/qa/mobile-provider-form.png",
    fullPage: true,
    caret: "initial",
  });
  await mobileProviderContext.close();

  const optOutBookingId = await seedPastConfirmedBooking({
    providerId: providerUser.uid,
    serviceId: cleaningServiceId,
    bookerId: bookerUser.uid,
    bookerEmail: BOOKER_EMAIL,
    bookerName: "Alex Booker",
  });
  await bookerPage.goto(`${APP_URL}/dashboard?view=booker`);
  const optOutCard = bookerPage
    .locator(".booking-card")
    .filter({ hasText: optOutBookingId });
  await expect(optOutCard).toBeVisible();
  await optOutCard.locator("summary").click();
  const optOutRating = optOutCard.locator(
    `input[name="rating-${optOutBookingId}"][value="4"]`,
  );
  await optOutRating.scrollIntoViewIfNeeded();
  await optOutRating.check({ force: true });
  const optOutToggle = optOutCard.getByRole("checkbox", {
    name: "Also share my review on Facebook",
  });
  await expect(optOutToggle).toBeChecked();
  await optOutToggle.uncheck();
  let unexpectedPopup = false;
  const onPopup = () => {
    unexpectedPopup = true;
  };
  bookerPage.on("popup", onPopup);
  await optOutCard
    .getByRole("button", { name: "Submit review" })
    .click();
  await expect(optOutCard.locator("summary")).toHaveCount(0);
  await bookerPage.waitForTimeout(500);
  expect(unexpectedPopup).toBe(false);
  bookerPage.off("popup", onPopup);
  const optedOutReview = await e2eDb
    .collection("reviews")
    .doc(optOutBookingId)
    .get();
  expect(optedOutReview.data()?.rating).toBe(4);

  await providerContext.close();
  await bookerContext.close();
});

test("persists the detected UI locale after sign-in and syncs a later switch", async ({
  browser,
}) => {
  await resetE2EState();
  const zhUser = await createE2EUser(
    "zh.e2e@example.com",
    "中文用户",
    E2E_PASSWORD,
  );
  const context = await browser.newContext({ locale: "zh-CN" });
  const page = await context.newPage();
  await page.goto(`${APP_URL}/sign-in?next=${encodeURIComponent("/")}`);
  await expect(
    page.getByRole("button", { name: "使用 Facebook 继续" }),
  ).toBeVisible();
  await expect(page.locator(".auth-lead")).toContainText("Facebook");
  await devSignIn(page, "zh.e2e@example.com");
  await expect(
    page.getByRole("heading", { level: 1, name: "问问街坊。" }),
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        (await e2eDb.collection("users").doc(zhUser.uid).get()).data()?.locale,
      { timeout: 20_000 },
    )
    .toBe("zh");

  await e2eDb.collection("providers").doc(zhUser.uid).set({
    uid: zhUser.uid,
    locale: "zh",
  });
  await page.getByRole("button", { name: "切换到英文" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect
    .poll(
      async () =>
        (await e2eDb.collection("providers").doc(zhUser.uid).get()).data()
          ?.locale,
      { timeout: 20_000 },
    )
    .toBe("en");
  await context.close();
});
