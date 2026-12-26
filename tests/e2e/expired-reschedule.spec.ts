import { test, expect } from "@playwright/test";
import { APP_URL, E2E_PASSWORD } from "./env";
import {
  createE2EUser,
  e2eDb,
  getOutbox,
  nextWeekday,
  resetE2EState,
  seedSecondProvider,
  yesterdayInToronto,
} from "./helpers";

test("an expired pending booking can be rescheduled to a future slot", async ({
  browser,
}) => {
  await resetE2EState();
  const email = "expired.booker@example.com";
  const booker = await createE2EUser(
    email,
    "Expired Booker",
    E2E_PASSWORD,
  );
  const providerId = "expired-provider-e2e";
  const serviceId = "svc-shelf";
  await seedSecondProvider(providerId, "providers/expired/work.png");
  const expiredDate = yesterdayInToronto();
  const oldPeriod = "morning";
  const bookingRef = e2eDb.collection("bookings").doc();
  const bookingId = bookingRef.id;
  await bookingRef.set({
    providerId,
    serviceId,
    bookerId: booker.uid,
    serviceSnapshot: {
      title: "Shelf repair",
      category: "handyman",
      priceCents: 4200,
      currency: "CAD",
      providerName: "Sam Second",
    },
    date: expiredDate,
    period: oldPeriod,
    status: "pending",
    availabilitySnapshot: { enabled: true, start: "09:00", end: "17:00" },
    contact: {
      bookerName: "Expired Booker",
      email,
      phone: "+1 (416) 555-0122",
      address: "123 King St W, Toronto, ON",
      doorNumber: "Unit 4",
    },
    serviceLocation: {
      lat: 43.6487,
      lng: -79.3832,
      formattedAddress: "123 King St W, Toronto, ON, Canada",
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await Promise.all([
    e2eDb
      .collection("slotLocks")
      .doc(`${providerId}__${expiredDate}__${oldPeriod}`)
      .set({ bookingId, providerId, serviceId, bookerId: booker.uid }),
    e2eDb
      .collection("bookerLocks")
      .doc(`${booker.uid}__${expiredDate}__${oldPeriod}`)
      .set({ bookingId, providerId, serviceId, bookerId: booker.uid }),
  ]);

  const context = await browser.newContext({ locale: "en-CA" });
  const page = await context.newPage();
  await page.goto(
    `${APP_URL}/sign-in?next=${encodeURIComponent("/dashboard?view=booker")}`,
  );
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(E2E_PASSWORD);
  await page.locator('.auth-email-form button[type="submit"]').click();
  await page.waitForURL("**/dashboard?view=booker");
  const card = page.locator(".booking-card").filter({ hasText: bookingId });
  await expect(card.locator(".status-badge")).toHaveText("Expired");
  await expect(
    card.getByRole("button", { name: "Cancel booking" }),
  ).toHaveCount(0);
  await card
    .getByRole("button", { name: "Change date or time" })
    .click();
  const panel = card.locator(".booking-reschedule-panel");
  await expect(panel.locator(".calendar-grid")).toBeVisible();
  const targetDate = nextWeekday(4);
  let selected = false;
  for (let attempt = 0; attempt < 4 && !selected; attempt += 1) {
    const available = panel.locator(
      `[data-date="${targetDate}"] .calendar-period-available`,
    );
    if ((await available.count()) > 0) {
      await available.first().click();
      selected = true;
      break;
    }
    const heading = panel.locator(".calendar-head h3");
    const month = await heading.innerText();
    await panel.getByRole("button", { name: "Next month" }).click();
    await expect(heading).not.toHaveText(month);
  }
  expect(selected).toBe(true);
  await panel
    .getByRole("button", { name: "Move booking to this time" })
    .click();
  await expect(card.locator(".status-badge")).toHaveText(
    "Waiting for confirmation",
  );
  const saved = (
    await e2eDb.collection("bookings").doc(bookingId).get()
  ).data();
  expect(saved).toMatchObject({
    date: targetDate,
    period: "morning",
    status: "pending",
    noticeSeq: 1,
  });
  expect(
    (
      await e2eDb
        .collection("slotLocks")
        .doc(`${providerId}__${expiredDate}__${oldPeriod}`)
        .get()
    ).exists,
  ).toBe(false);
  expect(
    (
      await e2eDb
        .collection("slotLocks")
        .doc(`${providerId}__${targetDate}__morning`)
        .get()
    ).data()?.bookingId,
  ).toBe(bookingId);
  await expect
    .poll(async () => (await getOutbox(bookingId)).map((mail) => mail.kind), {
      timeout: 30_000,
    })
    .toContain("booking-rescheduled");
  const mail = (await getOutbox(bookingId)).find(
    (item) => item.kind === "booking-rescheduled",
  );
  expect(mail?.to).toBe("sam.e2e@example.com");
  expect(mail?.text).toContain("Shelf repair");
  await context.close();
});
