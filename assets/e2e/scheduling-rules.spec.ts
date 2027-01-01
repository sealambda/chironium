import { expect, type Page, test } from "@playwright/test";

import { openPatientDetail, TIMEOUT_MS } from "./helpers";
import { devPlaywrightSendReminders, getPlaywrightE2EEnv } from "./playwright-session";
import {
  button,
  cancelAnytime,
  cancelAppointment,
  cancelLink,
  choose,
  choosePatient,
  clickFreeTime,
  createSchedulingOrg,
  editService,
  fillDetails,
  mailsTo,
  nextWeekDate,
  openNextWeek,
  repeat,
  saveDialog,
  section,
  startOnlineBooking,
  submitOnlineBooking,
  TIME_ZONE,
  weekday,
} from "./scheduling-helpers";

// The rules around time: notice, deadlines, reminders, simultaneous bookings and clock changes.
test.describe.configure({ mode: "serial", timeout: 120_000 });

const run = Date.now();
const orgName = `Schedule rules ${run}`;
const ownerEmail = `schedule-rules-owner-${run}@example.com`;
const rulesEmail = `schedule-rules-client-${run}@example.com`;

let page: Page;
let slug: string;

const dialog = () => page.getByRole("dialog");

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  ({ page, slug } = await createSchedulingOrg(browser, orgName, ownerEmail, ["Paula Patient"]));
});

test.afterAll(async () => {
  await page.context().close();
});

test("online rules limit clients but not staff, and never change existing appointments", async ({
  browser,
}) => {
  await editService(page, "Consultation", async () => {
    await dialog().getByLabel("Minimum notice (hours)").fill("336");
    await dialog().getByLabel("Cancel until (hours before)").fill("720");
  });

  const visitor = await startOnlineBooking(browser, slug, "Consultation");
  await visitor.getByTestId("booking-time").first().click();
  await fillDetails(visitor, rulesEmail, "Rita Rules");
  await submitOnlineBooking(visitor);
  await expect(visitor.getByText(/The online cancellation deadline has passed/)).toBeVisible();
  await expect(visitor.getByText(/Use the link in the email to cancel/)).toHaveCount(0);
  const booked = visitor.getByTestId("booking-confirmed-time");
  const bookedTime = (await booked.textContent())?.split("–")[0] ?? "";
  // One day of slack, because the test may run in another time zone.
  const thirteenDays = 13 * 24 * 60 * 60 * 1000;
  expect(new Date(bookedTime).getTime()).toBeGreaterThan(Date.now() + thirteenDays);

  await visitor.goto(await cancelLink(page, rulesEmail));
  await expect(visitor.getByText("It's too late to cancel online")).toBeVisible();
  // Every page writes the appointment's time the same way.
  await expect(visitor.getByTestId("cancel-appointment-time")).toContainText(bookedTime);
  await visitor.context().close();

  // Staff book within the notice period, and a double click books once.
  await openNextWeek(page);
  await clickFreeTime(page, 5, "10:00");
  await choose(dialog(), "Service", /Consultation/);
  await choosePatient(dialog(), "Paula Patient");
  await button(dialog(), "Book").dblclick();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  const friday = weekday(page, 5).getByTestId("calendar-entry");
  await expect(friday).toHaveCount(1, { timeout: TIMEOUT_MS });

  await editService(page, "Consultation", async () => {
    await dialog().getByLabel("Length (minutes)").fill("30");
    await dialog().getByRole("checkbox", { name: "Staff can book only" }).click();
  });
  const refused = await (await browser.newContext()).newPage();
  await refused.goto(`/book/${slug}`);
  await expect(refused.getByRole("button", { name: /^Yoga/ })).toBeVisible();
  await expect(refused.getByRole("button", { name: /^Consultation/ })).toHaveCount(0);
  await refused.context().close();

  // The appointment keeps its length, and staff cancel after the clients' deadline.
  await openNextWeek(page);
  await friday.click();
  await expect(dialog()).toContainText("10:00–11:00");
  await cancelAppointment(dialog());
  await expect(friday).toHaveCount(0, { timeout: TIMEOUT_MS });
});

test("a moved appointment gets one reminder, for its new time", async () => {
  const entry = page.getByTestId("calendar-entry").filter({ hasText: "Rita Rules" });
  await openNextWeek(page);
  await expect(async () => {
    await button(page, "Next").click();
    await expect(entry).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await entry.click();
  await button(dialog(), "Move").click();
  const times = dialog().getByRole("button", { name: /^\d\d:\d\d$/ });
  await expect(times.first()).toBeVisible({ timeout: TIMEOUT_MS });
  const oldTime = (await entry.textContent())?.match(/\d{2}:\d{2}/u)?.[0];
  const newTime = (await times.allTextContents()).find((time) => time !== oldTime) ?? "";
  await button(dialog(), newTime).click();
  await button(dialog(), "Move here").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  await devPlaywrightSendReminders(page.request, { ...getPlaywrightE2EEnv(), name: orgName });
  const reminders = (await mailsTo(page, rulesEmail)).filter(({ subject }) =>
    subject.startsWith("Reminder:"),
  );
  expect(reminders).toHaveLength(1);
  expect(reminders[0]?.text_body).toContain(`${newTime} (${TIME_ZONE})`);
  // Emails never name the service.
  expect(reminders[0]?.text_body).not.toContain("Consultation");

  // The next test books online again.
  await editService(page, "Consultation", async () => {
    await dialog().getByLabel("Length (minutes)").fill("60");
    await dialog().getByLabel("Minimum notice (hours)").fill("2");
    await dialog().getByLabel("Cancel until (hours before)").fill("24");
    await dialog().getByRole("checkbox", { name: "Staff can book only" }).click();
  });
});

test("a series sends one confirmation with every date", async () => {
  const confirmations = async () =>
    (await mailsTo(page, rulesEmail)).filter(({ subject }) =>
      /^Your (\d+ appointments|appointment) at [^:]*\d$/.test(subject),
    );
  const before = (await confirmations()).length;

  await openNextWeek(page);
  await clickFreeTime(page, 4, "10:00");
  await choose(dialog(), "Service", /Consultation/);
  await choosePatient(dialog(), "Rita Rules");
  await repeat(dialog(), "3");
  await button(dialog(), "Book 3 appointments").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  await expect
    .poll(async () => (await confirmations()).length, { timeout: TIMEOUT_MS })
    .toBe(before + 1);
  const [mail] = await confirmations();
  expect(mail?.subject).toBe(`Your 3 appointments at ${orgName}`);
  const dates = mail?.text_body?.match(/Thursday, [^,]+, \d{4}, 10:00/g) ?? [];
  expect(new Set(dates).size).toBe(3);
});

test("an online client is matched to a patient only by both name and email", async ({
  browser,
}) => {
  const bookAs = async (name: string, email: string) => {
    const visitor = await startOnlineBooking(browser, slug, "Consultation");
    await visitor.getByTestId("booking-time").first().click();
    await fillDetails(visitor, email, name);
    await submitOnlineBooking(visitor);
    await visitor.context().close();
  };
  const inList = (name: string) => page.getByRole("table").getByText(name, { exact: true });
  const appointments = page.getByTestId("patient-appointments").getByText(/Consultation/);

  await openPatientDetail(page, "Rita Rules");
  await expect(appointments).toHaveCount(4, { timeout: TIMEOUT_MS });

  // Upper and lower case don't matter.
  await bookAs("rita RULES", rulesEmail.toUpperCase());
  // Families often share an email address, so another name is another patient.
  await bookAs("Rosa Rules", rulesEmail);

  await openPatientDetail(page, "Rosa Rules");
  await expect(appointments).toHaveCount(1, { timeout: TIMEOUT_MS });
  await page.goto("/app/patients");
  await expect(inList("Rosa Rules")).toHaveCount(1, { timeout: TIMEOUT_MS });
  await expect(inList("Rita Rules")).toHaveCount(1);
  await openPatientDetail(page, "Rita Rules");
  await expect(appointments).toHaveCount(5, { timeout: TIMEOUT_MS });
});

test("when two clients book the same time at once, only one gets it", async ({ browser }) => {
  const visitors = await Promise.all(
    ["first", "second"].map(async (name) => {
      const visitor = await startOnlineBooking(browser, slug, "Consultation");
      await visitor.getByTestId("booking-time").first().click();
      await fillDetails(visitor, `${name}-${run}@example.com`);
      return visitor;
    }),
  );
  await Promise.all(
    visitors.map((visitor) => visitor.getByRole("button", { name: "Book appointment" }).click()),
  );
  const outcomes = await Promise.all(
    visitors.map(async (visitor) => {
      const confirmed = visitor.getByText("Your appointment is booked");
      const taken = visitor.getByText("These are the nearest free times.", { exact: false });
      await expect(confirmed.or(taken)).toBeVisible({ timeout: TIMEOUT_MS });
      return (await confirmed.isVisible()) ? "booked" : "taken";
    }),
  );
  expect(outcomes.filter((outcome) => outcome === "booked")).toHaveLength(1);
  await Promise.all(visitors.map((visitor) => visitor.context().close()));
});

test("moving a session and all later ones shifts the whole series", async () => {
  const wednesday = weekday(page, 3).getByTestId("calendar-entry");
  await openNextWeek(page);
  await clickFreeTime(page, 3, "10:00");
  await choose(dialog(), "Service", /Yoga/);
  await repeat(dialog(), "3");
  await button(dialog(), "Book 3 appointments").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  await wednesday.filter({ hasText: "10:00" }).click();
  await button(dialog(), "Move").click();
  await button(dialog(), "11:00").click();
  await button(dialog(), "This and all later ones").click();
  await button(dialog(), "Move appointments (3)").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  for (let week = 0; week < 3; week += 1) {
    await expect(wednesday.filter({ hasText: "11:00" })).toHaveCount(1, { timeout: TIMEOUT_MS });
    await expect(wednesday.filter({ hasText: "10:00" })).toHaveCount(0);
    await button(page, "Next").click();
  }
});

test("a series keeps its local time all year, except when the clocks jump over it", async () => {
  await page.goto("/app/settings?tab=scheduling");
  await button(section(page, "Weekly hours"), "Edit hours").click();
  await saveDialog(page, async () => {
    await button(dialog(), "Add hours on Sunday").click();
    await dialog().getByLabel("Sunday from").fill("01:00");
    await dialog().getByLabel("Sunday to").fill("05:00");
  });

  await openNextWeek(page);
  // Clocks jump from 02:00 to 03:00 on the last Sunday of March, so don't start on it.
  const [month = 0, day = 0] = nextWeekDate(7, TIME_ZONE).split("/").map(Number);
  if (month === 3 && day > 24) {
    await button(page, "Next").click();
  }
  await clickFreeTime(page, 7, "02:30");
  await choose(dialog(), "Service", /Yoga/);
  await repeat(dialog(), "52");
  const occurrences = dialog().getByTestId("series-occurrence");
  await expect(occurrences).toHaveCount(52, { timeout: TIMEOUT_MS });
  await expect(occurrences.filter({ hasText: "the clocks change" })).toHaveCount(1);
  await expect(occurrences.filter({ hasText: "02:30" })).toHaveCount(51);
});

test("a retry after the appointment was cancelled offers other times", async ({ browser }) => {
  const email = `lost-answer-${run}@example.com`;
  await cancelAnytime(page, "Consultation");
  const visitor = await startOnlineBooking(browser, slug, "Consultation");
  await visitor.getByTestId("booking-time").first().click();
  await fillDetails(visitor, email);

  // The booking arrives, but its answer gets lost.
  await visitor.route("**/book/gql*", async (route) => {
    await route.fetch();
    await route.abort();
  });
  const book = visitor.getByRole("button", { name: "Book appointment" });
  await book.click();
  await expect(visitor.getByRole("alert")).toBeVisible({ timeout: TIMEOUT_MS });
  await visitor.unroute("**/book/gql*");

  await page.goto(await cancelLink(page, email));
  await page.getByTestId("cancel-appointment-submit").click();
  await expect(page.getByText("Your appointment is cancelled")).toBeVisible();

  await book.click();
  const alert = visitor.getByRole("alert");
  await expect(alert).toContainText("already cancelled", { timeout: TIMEOUT_MS });
  await alert.getByTestId("booking-time").first().click();
  await submitOnlineBooking(visitor);
  await visitor.context().close();
});
