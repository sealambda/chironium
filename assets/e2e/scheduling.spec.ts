import { expect, type Page, test } from "@playwright/test";

import { createSessionContext, openPatientDetail, TIMEOUT_MS } from "./helpers";
import { devPlaywrightSwitchScheduling, getPlaywrightE2EEnv } from "./playwright-session";
import {
  bookYoga,
  button,
  cancelAnytime,
  cancelAppointment,
  cancelLink,
  choose,
  choosePatient,
  clearWeekdayHours,
  clickFreeTime,
  createOrgWithPractitioner,
  expectToast,
  fillDetails,
  nextWeekDate,
  openNextWeek,
  repeat,
  section,
  startOnlineBooking,
  submitOnlineBooking,
  TIME_ZONE,
  weekday,
} from "./scheduling-helpers";

// One organization goes through the whole story, so later tests build on earlier ones.
test.describe.configure({ mode: "serial", timeout: 120_000 });

const run = Date.now();
const orgName = `Schedule ${run}`;
const ownerEmail = `schedule-owner-${run}@example.com`;
const clientEmail = `schedule-client-${run}@example.com`;
const OWNER = "Olga Owner";

let page: Page;
let slug: string;

const dialog = () => page.getByRole("dialog");
const entries = () => page.getByTestId("calendar-entry");
const settings = () => page.getByTestId("scheduling-settings");
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  page = await createOrgWithPractitioner(browser, orgName, ownerEmail, [
    "Paula Patient",
    "Peter Patient",
  ]);
});

test.afterAll(async () => {
  await page.context().close();
});

test("scheduling is off until the operator switches it on", async () => {
  await page.goto("/app/settings?tab=scheduling");
  await expect(page.getByRole("link", { name: "General", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
    { timeout: TIMEOUT_MS },
  );
  await expect(page.getByRole("link", { name: "Scheduling", exact: true })).toHaveCount(0);
  await expect(settings()).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Schedule" })).toHaveCount(0);
  await page.goto("/app/schedule");
  await expect(page).toHaveURL(/\/app\/patients/, { timeout: TIMEOUT_MS });

  slug = await devPlaywrightSwitchScheduling(page.request, {
    ...getPlaywrightE2EEnv(),
    name: orgName,
    enabled: true,
  });
  await page.goto("/app/schedule");
  await expect(page.getByText("Set up your schedule")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(page, "Open settings").click();
  await expect(page).toHaveURL(/tab=scheduling/);
  await expect(settings()).toBeVisible();
  await expect(settings().getByText("On", { exact: true })).toHaveCount(0);
  await expect(settings().getByRole("link", { name: `/book/${slug}` })).toBeVisible();
});

test("the owner sets up hours, a room, services and a closure", async () => {
  await button(section(page, "Weekly hours"), "Edit hours").click();
  await button(dialog(), "Add hours on Monday").click();
  await button(dialog(), "Copy Monday to Tuesday–Friday").click();
  await dialog().getByLabel("Friday to").fill("08:00");
  await expect(dialog().getByText(/must end after it starts/)).toBeVisible();
  await expect(button(dialog(), "Save")).toBeDisabled();
  await dialog().getByLabel("Friday to").fill("13:00");
  await button(dialog(), "Save").click();
  await expect(section(page, "Weekly hours")).toContainText("Fri 09:00–13:00");

  await button(section(page, "Resources"), "Add resource").click();
  await expect(dialog()).toHaveAccessibleName("Add resource");
  await dialog().getByLabel("Name").fill("Room 1");
  await button(dialog(), "Save").click();
  await expect(section(page, "Resources")).toContainText("Always available");

  await button(section(page, "Services"), "Add service").click();
  await dialog().getByLabel("Service name").fill("Consultation");
  await dialog().getByLabel("Cleanup after (minutes)").fill("15");
  await dialog().getByRole("checkbox", { name: OWNER }).click();
  await dialog().getByRole("checkbox", { name: "Room 1" }).click();
  await button(dialog(), "Save").click();
  await expect(section(page, "Services")).toContainText("60 min · Olga Owner, Room 1");

  await button(section(page, "Services"), "Add service").click();
  await dialog().getByLabel("Service name").fill("Yoga");
  await dialog().getByLabel("Places (more than 1 for a group)").fill("2");
  await dialog().getByRole("checkbox", { name: OWNER }).click();
  await button(dialog(), "Save").click();
  await expect(section(page, "Services")).toContainText("2 places");

  await button(section(page, "Closures and time off"), "Add closure").click();
  await dialog().getByTestId("closure-from").fill(nextWeekDate(2, TIME_ZONE));
  await dialog().getByLabel("Reason (optional, staff only)").fill("Staff outing");
  await button(dialog(), "Save").click();
  await expect(section(page, "Closures and time off")).toContainText(
    "Whole organization · Staff outing",
  );
});

test("a closed day offers no free time", async () => {
  await openNextWeek(page);
  await expect(button(weekday(page, 1), /^Book at/).first()).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(button(weekday(page, 2), /^Book at/)).toHaveCount(0);
  await expect(button(weekday(page, 3), /^Book at/).first()).toBeVisible();

  await page.goto("/app/settings?tab=scheduling");
  await button(section(page, "Closures and time off"), "Delete").click();
  await button(page.getByRole("alertdialog"), "Delete").click();
  await expect(section(page, "Closures and time off")).toContainText("No upcoming closures.");
});

test("staff book by clicking a free time", async () => {
  await openNextWeek(page);
  await clickFreeTime(page, 1, "10:00");
  await choose(dialog(), "Service", /Consultation/);
  await choosePatient(dialog(), "Paula Patient");
  await expect(button(dialog(), "10:00")).toHaveAttribute("aria-pressed", "true");
  await button(dialog(), "Book").click();
  await expectToast(page, "Appointment booked.");
  await expect(entries()).toContainText("Paula Patient · Consultation");

  // The room is taken too, and the cleanup blocks the next start.
  await button(page, "Day").click();
  await expect(page.getByRole("combobox", { name: "Schedule shown" })).toHaveCount(0);
  await expect(page.getByTestId("calendar-grid").getByRole("region")).toHaveCount(1);
  await button(page, "Week").click();
  await button(page, "Resources").click();
  await expect(entries()).toContainText("Paula Patient · Consultation");
  await button(page, "Practitioners").click();
  await clickFreeTime(page, 1, "09:00");
  await expect(dialog().getByTestId("only-service")).toContainText("Yoga");
  await page.keyboard.press("Escape");
  await clickFreeTime(page, 1, "11:15");
  await choose(dialog(), "Service", /Consultation/);
  await expect(button(dialog(), "09:00")).toHaveCount(0);
  await expect(button(dialog(), "11:00")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await openPatientDetail(page, "Paula Patient");
  const card = page.getByTestId("patient-appointments");
  await expect(card).toContainText("Consultation");
  const toggle = button(card, "Appointments");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(card.getByText("Consultation")).toHaveCount(0);
  await toggle.click();
  await expect(card.getByText("Consultation")).toBeVisible();
});

test("a stale edit is refused with an explanation, then the appointment moves", async ({
  browser,
}) => {
  await openNextWeek(page);
  await entries().first().click();
  await button(dialog(), "Move").click();
  await expect(button(dialog(), "11:30")).toBeVisible({ timeout: TIMEOUT_MS });

  const { context, page: other } = await createSessionContext(browser, page, ownerEmail);
  await openNextWeek(other);
  await other.getByTestId("calendar-entry").first().click();
  await other.getByRole("button", { name: "Move", exact: true }).click();
  await other.getByRole("button", { name: "11:00", exact: true }).click();
  await other.getByRole("button", { name: "Move here" }).click();
  await expect(other.getByText("Appointment moved.")).toBeVisible({ timeout: TIMEOUT_MS });
  await context.close();

  await button(dialog(), "11:30").click();
  await button(dialog(), "Move here").click();
  await expect(dialog().getByText(/Someone else changed this/)).toBeVisible();
  await expect(dialog()).toContainText("11:00–12:00");

  // Another day needs another time: the one picked before is off screen.
  const moveHere = button(dialog(), "Move here");
  await button(dialog(), "11:30").click();
  await expect(moveHere).toBeEnabled();
  await dialog().getByTestId("free-time-date").fill(nextWeekDate(2, TIME_ZONE));
  await expect(moveHere).toBeDisabled();
  await dialog().getByTestId("free-time-date").fill(nextWeekDate(1, TIME_ZONE));
  await button(dialog(), "11:30").click();
  await moveHere.click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  await expect(entries()).toContainText("11:30");

  // Moved twice by now, it still reserves the time it shows, and only that one.
  await clickFreeTime(page, 1, "10:00");
  await choose(dialog(), "Service", /Consultation/);
  await expect(button(dialog(), "10:15")).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(button(dialog(), "11:30")).toHaveCount(0);
  await expect(button(dialog(), "12:00")).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("a calendar that can't be loaded never looks free", async () => {
  await page.route("**/gql*", async (route) => {
    const body = route.request().postData() ?? "";
    await (/query (Calendar|PatientAppointments)\b/.test(body) ? route.abort() : route.fallback());
  });
  await page.goto("/app/schedule");
  await expect(page.getByText("The calendar could not be loaded.")).toBeVisible({
    timeout: TIMEOUT_MS,
  });
  await expect(page.getByRole("button", { name: /^Book at/ })).toHaveCount(0);
  await openPatientDetail(page, "Paula Patient");
  const card = page.getByTestId("patient-appointments");
  await expect(card).toContainText("The appointments could not be loaded.", {
    timeout: TIMEOUT_MS,
  });
  await expect(card).not.toContainText("No upcoming appointments");
  await page.unroute("**/gql*");
  await button(card, "Try again").click();
  await expect(card).toContainText("Consultation", { timeout: TIMEOUT_MS });
  await openNextWeek(page);
});

test("staff mark a client arrived, undo it, and cancel", async () => {
  await entries().first().click();
  await expect(button(dialog(), "Arrived")).toHaveCount(0);
  await expect(button(dialog(), "No-show")).toHaveCount(0);
  await page.clock.setFixedTime(new Date(`${nextWeekDate(1, TIME_ZONE)} 14:00:00`));
  await page.keyboard.press("Escape");
  await entries().first().click();
  await button(dialog(), "Arrived").click();
  await expect(button(dialog(), "Undo")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(dialog(), "Undo").click();
  await button(dialog(), "No-show").click();
  await expect(button(dialog(), "Undo")).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(button(dialog(), "Cancel appointment")).toBeDisabled();
  await expect(dialog().getByText(/marked as a no-show/)).toBeVisible({ timeout: TIMEOUT_MS });
  await button(dialog(), "Undo").click();
  await expect(button(dialog(), "Arrived")).toBeVisible({ timeout: TIMEOUT_MS });
  await cancelAppointment(dialog());
  await expect(entries()).toHaveCount(0, { timeout: TIMEOUT_MS });
  await page.clock.setFixedTime(new Date());
});

test("a series shows dates that are not free, and cancels from one date on", async () => {
  await clickFreeTime(page, 2, "10:00");
  await bookYoga(dialog());

  await button(page, "Previous").click();
  await button(page, "Next").click();
  await clickFreeTime(page, 3, "09:00");
  await choose(dialog(), "Service", /Yoga/);
  await repeat(dialog(), "3");
  await expect(dialog().getByTestId("series-occurrence")).toHaveCount(3, { timeout: TIMEOUT_MS });
  await button(dialog(), "Book 3 appointments").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  // The same dates again: all are taken now, and one gets another time.
  await clickFreeTime(page, 3, "10:00");
  await choose(dialog(), "Service", /Yoga/);
  await repeat(dialog(), "4");
  await expect(dialog().getByTestId("series-occurrence")).toHaveCount(4, { timeout: TIMEOUT_MS });
  await button(dialog(), "Book 4 appointments").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  await button(page, "Next").click();
  await expect(entries()).toHaveCount(2, { timeout: TIMEOUT_MS });
  await entries().first().click();
  await expect(dialog().getByText("Part of a series")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(dialog(), "Cancel session").click();
  await button(dialog(), "This and all later ones").click();
  await button(dialog(), "Cancel appointments (2)").click();
  await expect(entries()).toHaveCount(1, { timeout: TIMEOUT_MS });
  await button(page, "Next").click();
  await expect(entries()).toHaveCount(1, { timeout: TIMEOUT_MS });
  await button(page, "Previous").click();
  await button(page, "Previous").click();
  await expect(entries()).toHaveCount(3, { timeout: TIMEOUT_MS });
});

test("a series books around a taken date", async () => {
  // Two weeks ahead, Thursday at 09:00 is taken first.
  await button(page, "Next").click();
  await clickFreeTime(page, 4, "09:00");
  await bookYoga(dialog());
  await button(page, "Previous").click();

  await clickFreeTime(page, 4, "09:00");
  await choose(dialog(), "Service", /Yoga/);
  await repeat(dialog(), "3");
  await expect(dialog().getByText("Will be skipped: already taken")).toBeVisible({
    timeout: TIMEOUT_MS,
  });
  await expect(button(dialog(), "Book 2 appointments")).toBeEnabled();
  await button(dialog(), "Pick another time").click();
  await button(dialog().getByTestId("series-preview"), "10:00").click();
  await expect(dialog().getByText(/^Moved to/)).toBeVisible();
  await button(dialog(), "Book 3 appointments").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
});

test("staff fill a group session until it is full", async ({ browser }) => {
  await entries().filter({ hasText: "10:00" }).first().click();
  await expect(dialog().getByText("Places taken: 0/2")).toBeVisible({ timeout: TIMEOUT_MS });
  await choosePatient(dialog(), "Paula Patient");
  await button(dialog(), "Add").click();
  await expect(dialog().getByText("Places taken: 1/2")).toBeVisible({ timeout: TIMEOUT_MS });
  await dialog().getByRole("combobox", { name: "Patient" }).fill("Paula");
  await expect(page.getByText("No patients found.")).toBeVisible();
  await choosePatient(dialog(), "Peter Patient");
  await button(dialog(), "Add").click();
  await expect(dialog().getByText("Every place is taken.")).toBeVisible({ timeout: TIMEOUT_MS });

  const visitor = await startOnlineBooking(browser, slug, "Yoga");
  const full = visitor.getByTestId("booking-time").filter({ hasText: "Full" });
  await expect(full).toHaveCount(1, { timeout: TIMEOUT_MS });
  await expect(full).toBeDisabled();
  await visitor.context().close();

  await button(dialog(), "Remove Peter Patient").click();
  await button(dialog(), "Release place").click();
  await expect(dialog().getByText("Places taken: 1/2")).toBeVisible({ timeout: TIMEOUT_MS });

  await page.clock.setFixedTime(new Date(`${nextWeekDate(2, TIME_ZONE)} 11:00:00`));
  await page.keyboard.press("Escape");
  await weekday(page, 2).getByTestId("calendar-entry").click();
  // Someone can still walk in after the first arrival.
  await button(dialog(), "Arrived").click();
  await expect(button(dialog(), "Undo")).toBeVisible({ timeout: TIMEOUT_MS });
  await choosePatient(dialog(), "Peter Patient");
  await button(dialog(), "Add").click();
  await expect(dialog().getByText("Every place is taken.")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(dialog(), "Remove Peter Patient").click();
  await button(dialog(), "Release place").click();
  await button(dialog(), "Undo").click();
  await expect(button(dialog(), "Cancel session")).toBeVisible({ timeout: TIMEOUT_MS });
  await page.keyboard.press("Escape");
  await expect(entries().filter({ hasText: "Yoga 1/2" })).toHaveCount(1);
  await page.clock.setFixedTime(new Date());
});

test("clients book a place in a session online", async ({ browser }) => {
  const visitor = await startOnlineBooking(browser, slug, "Yoga");
  await visitor.getByTestId("booking-time").filter({ hasText: "Places left: 1" }).first().click();
  await fillDetails(visitor, clientEmail);
  await submitOnlineBooking(visitor);
  await visitor.context().close();
});

test("clients book online, choose again when a time is taken, and cancel by email", async ({
  browser,
}) => {
  await cancelAnytime(page, "Consultation");
  const visitor = await startOnlineBooking(browser, slug, "Consultation");
  await visitor.getByTestId("booking-time").first().click();
  await visitor.getByRole("button", { name: "Book appointment" }).click();
  await expect(visitor.getByLabel("First name")).toHaveAttribute("aria-invalid", "true");
  await fillDetails(visitor, clientEmail);

  // Someone else takes the same time first.
  const rival = await startOnlineBooking(browser, slug, "Consultation");
  await rival.getByTestId("booking-time").first().click();
  await fillDetails(rival, `rival-${run}@example.com`);
  await submitOnlineBooking(rival);
  await rival.context().close();

  await visitor.getByRole("button", { name: "Book appointment" }).click();
  await expect(
    visitor.getByText("These are the nearest free times.", { exact: false }),
  ).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(visitor.getByLabel("Email")).toHaveValue(clientEmail);
  await expect(button(visitor, "Book appointment")).toBeDisabled();
  await visitor.getByRole("alert").getByTestId("booking-time").last().click();
  await visitor.getByRole("button", { name: "Book appointment" }).click();
  await expect(
    visitor.getByText(`We sent a confirmation to ${clientEmail}`, { exact: false }),
  ).toBeVisible({ timeout: TIMEOUT_MS });

  await button(visitor, "Book another appointment").click();
  await visitor.getByRole("button", { name: /^Consultation/ }).click();
  await visitor.getByTestId("booking-time").first().click();
  await expect(visitor.getByLabel("First name")).toHaveValue("");
  await expect(visitor.getByLabel("Email")).toHaveValue("");
  const link = await cancelLink(page, clientEmail);
  await visitor.goto(link);
  await expect(visitor.getByTestId("cancel-appointment-time")).toBeVisible();
  // Opening the link changes nothing: email scanners open links too.
  await visitor.getByRole("link", { name: "Keep appointment" }).click();
  await visitor.goto(link);
  await visitor.getByTestId("cancel-appointment-submit").click();
  await visitor.goto(link);
  await expect(visitor.getByTestId("cancel-appointment-submit")).toHaveCount(0);
  await visitor.context().close();
});

test("a phone shows one practitioner's day as a list", async () => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/app/schedule");
  await expect(page.getByTestId("calendar-grid")).toBeHidden();
  // Seven days ahead always includes a weekday with free time.
  const free = page.getByTestId("day-agenda").getByRole("button", { name: "Book", exact: true });
  await expect(async () => {
    await button(page, "Next").click();
    await expect(free.first()).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await free.first().click();
  await expect(dialog()).toBeVisible();
  expect((await dialog().boundingBox())?.width).toBeLessThanOrEqual(375);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("switching scheduling off hides everything and keeps the data", async () => {
  const operator = { ...getPlaywrightE2EEnv(), name: orgName };
  await devPlaywrightSwitchScheduling(page.request, { ...operator, enabled: false });
  await page.goto("/app/schedule");
  await expect(page).toHaveURL(/\/app\/patients/, { timeout: TIMEOUT_MS });
  await expect(page.getByRole("link", { name: "Schedule" })).toHaveCount(0);
  expect((await page.goto(`/book/${slug}`))?.status()).toBe(404);

  await devPlaywrightSwitchScheduling(page.request, { ...operator, enabled: true });
  await openNextWeek(page);
  await expect(entries().filter({ hasText: "Yoga 2/2" })).toHaveCount(1, { timeout: TIMEOUT_MS });
});

test("clearing weekly hours preserves access to existing appointments", async () => {
  await clearWeekdayHours(page);
  await openNextWeek(page);
  await expect(page.getByText("Set up your schedule")).toBeVisible();
  await entries().filter({ hasText: "Yoga 2/2" }).click();
  await expect(page.getByTestId("appointment-dialog")).toBeVisible();
});
