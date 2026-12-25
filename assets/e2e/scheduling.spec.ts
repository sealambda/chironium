import { expect, type Page, test } from "@playwright/test";

import {
  acceptInvitation,
  bootstrapSession,
  createOrg,
  createPatient,
  createSessionContext,
  inviteUser,
  makePractitioner,
  openPatientDetail,
  TIMEOUT_MS,
} from "./helpers";
import { devPlaywrightEnableScheduling, getPlaywrightE2EEnv } from "./playwright-session";
import {
  button,
  cancelLink,
  choose,
  choosePatient,
  clickFreeTime,
  expectToast,
  fillDetails,
  openNextWeek,
  startOnlineBooking,
} from "./scheduling-helpers";

// One organization goes through the whole story, so later tests build on earlier ones.
test.describe.configure({ mode: "serial", timeout: 120_000 });

const run = Date.now();
const orgName = `Schedule ${run}`;
const ownerEmail = `schedule-owner-${run}@example.com`;
const colleagueEmail = `schedule-colleague-${run}@example.com`;
const clientEmail = `schedule-client-${run}@example.com`;
const OWNER = "Olga Owner";
const COLLEAGUE = "Carl Colleague";

let page: Page;
let slug: string;

const dialog = () => page.getByRole("dialog");
const entries = () => page.getByTestId("calendar-entry");
const settings = () => page.getByTestId("scheduling-settings");
const section = (name: string) => settings().getByRole("region", { name });
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  page = await (await browser.newContext()).newPage();
  await bootstrapSession(page, ownerEmail);
  await createOrg(page, orgName);
  await page.goto("/app/settings");
  await makePractitioner(page, ownerEmail, "Olga", "Owner");
  await createPatient(page, "Paula Patient");
  await createPatient(page, "Peter Patient");
});

test.afterAll(async () => {
  await page.context().close();
});

test("scheduling is off until the operator switches it on", async () => {
  await page.goto("/app/settings");
  await expect(settings().getByText("Off", { exact: true })).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(page.getByRole("link", { name: "Schedule" })).toHaveCount(0);
  await page.goto("/app/schedule");
  await expect(page.getByText("Scheduling is off")).toBeVisible();

  const { baseURL, secret } = getPlaywrightE2EEnv();
  slug = await devPlaywrightEnableScheduling(page.request, { baseURL, secret, name: orgName });
  await page.goto("/app/schedule");
  await expect(page.getByText("Set up your schedule")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(page, "Open settings").click();
  await expect(settings().getByText("On", { exact: true })).toBeVisible();
  await expect(settings().getByRole("link", { name: `/book/${slug}` })).toBeVisible();
});

test("the owner sets up hours, a room, services and a closure", async () => {
  await button(section("Weekly Hours"), "Edit hours").click();
  await button(dialog(), "Add hours on Monday").click();
  await button(dialog(), "Copy Monday to Tuesday–Friday").click();
  await dialog().getByLabel("Friday to").fill("08:00");
  await expect(dialog().getByText(/must end after it starts/)).toBeVisible();
  await expect(button(dialog(), "Save")).toBeDisabled();
  await dialog().getByLabel("Friday to").fill("13:00");
  await button(dialog(), "Save").click();
  await expect(section("Weekly Hours")).toContainText("Fri 09:00–13:00");

  await button(section("Rooms and Equipment"), "Add room or equipment").click();
  await dialog().getByLabel("Name").fill("Room 1");
  await button(dialog(), "Save").click();
  await expect(section("Rooms and Equipment")).toContainText("Always available");

  await button(section("Services"), "Add service").click();
  await dialog().getByLabel("Service name").fill("Consultation");
  await dialog().getByLabel("Cleanup after (minutes)").fill("15");
  await dialog().getByRole("checkbox", { name: OWNER }).click();
  await dialog().getByRole("checkbox", { name: "Room 1" }).click();
  await button(dialog(), "Save").click();
  await expect(section("Services")).toContainText("60 min · Olga Owner, Room 1");

  await button(section("Services"), "Add service").click();
  await dialog().getByLabel("Service name").fill("Yoga");
  await dialog().getByLabel("Places (more than 1 for a group)").fill("2");
  await dialog().getByRole("checkbox", { name: OWNER }).click();
  await button(dialog(), "Save").click();
  await expect(section("Services")).toContainText("2 places");

  await button(section("Closures and Time Off"), "Add closure").click();
  await dialog().getByLabel("Reason (optional, staff only)").fill("Staff outing");
  await button(dialog(), "Save").click();
  await expect(section("Closures and Time Off")).toContainText("Whole organization · Staff outing");
});

test("a closed day offers no free time", async () => {
  await page.goto("/app/schedule");
  // Today is closed by the outing.
  await expect(page.getByTestId("calendar-grid")).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(button(page.getByTestId("calendar-grid"), /^Book at/)).toHaveCount(0);

  await page.goto("/app/settings");
  await button(section("Closures and Time Off"), "Delete").click();
  await button(page.getByRole("alertdialog"), "Delete").click();
  await expect(section("Closures and Time Off")).toContainText("No upcoming closures.");
});

test("staff book by clicking a free time", async () => {
  await openNextWeek(page);
  await clickFreeTime(page, 1, "10:00");
  await choose(dialog(), "Service", /Consultation/);
  await choosePatient(dialog(), "Paula Patient");
  await expect(button(dialog(), "10:00")).toHaveAttribute("aria-pressed", "true");
  await button(dialog(), "Book").click();
  await expectToast(page, "Appointment booked.");
  await expect(entries()).toContainText("Consultation · Paula Patient");

  // The room is taken too, and the cleanup blocks the next start.
  await button(page, "Rooms").click();
  await expect(entries()).toContainText("Consultation · Paula Patient");
  await button(page, "Practitioners").click();
  await clickFreeTime(page, 1, "09:00");
  await choose(dialog(), "Service", /Consultation/);
  await expect(button(dialog(), "11:15")).toBeVisible();
  await expect(button(dialog(), "11:00")).toHaveCount(0);
  await expect(button(dialog(), "09:00")).toHaveCount(0);
  await expect(dialog().getByText(/doesn't fit this service/)).toBeVisible();
  await page.keyboard.press("Escape");

  await openPatientDetail(page, "Paula Patient");
  await expect(page.getByTestId("patient-appointments")).toContainText("Consultation");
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

  await button(dialog(), "11:30").click();
  await button(dialog(), "Move here").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  await expect(entries()).toContainText("11:30");
});

test("staff mark a client arrived, undo it, and cancel", async () => {
  await entries().first().click();
  await button(dialog(), "Arrived").click();
  await expect(button(dialog(), "Undo")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(dialog(), "Undo").click();
  await button(dialog(), "No-show").click();
  await expect(button(dialog(), "Undo")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(dialog(), "Undo").click();
  await expect(button(dialog(), "Arrived")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(dialog(), "Cancel appointment").click();
  await button(dialog(), "Yes, cancel").click();
  await expect(entries()).toHaveCount(0, { timeout: TIMEOUT_MS });
});

test("a series shows dates that are not free, and cancels from one date on", async () => {
  await clickFreeTime(page, 2, "10:00");
  await choose(dialog(), "Service", /Yoga/);
  await button(dialog(), "Book").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  await button(page, "Previous").click();
  await button(page, "Next").click();
  await clickFreeTime(page, 3, "09:00");
  await choose(dialog(), "Service", /Yoga/);
  await dialog().getByRole("checkbox", { name: "Repeat" }).click();
  await dialog().getByLabel("How many times").fill("3");
  await expect(dialog().getByTestId("series-occurrence")).toHaveCount(3, { timeout: TIMEOUT_MS });
  await button(dialog(), "Book 3 appointments").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  // The same dates again: all are taken now, and one gets another time.
  await clickFreeTime(page, 3, "10:00");
  await choose(dialog(), "Service", /Yoga/);
  await dialog().getByRole("checkbox", { name: "Repeat" }).click();
  await dialog().getByLabel("How many times").fill("4");
  await expect(dialog().getByTestId("series-occurrence")).toHaveCount(4, { timeout: TIMEOUT_MS });
  await button(dialog(), "Book 4 appointments").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  await button(page, "Next").click();
  await expect(entries()).toHaveCount(2, { timeout: TIMEOUT_MS });
  await entries().first().click();
  await expect(dialog().getByText("Part of a series")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(dialog(), "Cancel session").click();
  await button(dialog(), "This and all later ones").click();
  await button(dialog(), "Yes, cancel").click();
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
  await choose(dialog(), "Service", /Yoga/);
  await button(dialog(), "Book").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  await button(page, "Previous").click();

  await clickFreeTime(page, 4, "09:00");
  await choose(dialog(), "Service", /Yoga/);
  await dialog().getByRole("checkbox", { name: "Repeat" }).click();
  await dialog().getByLabel("How many times").fill("3");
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

test("staff fill a group session until it is full", async () => {
  await entries().filter({ hasText: "10:00" }).first().click();
  await expect(dialog().getByText("Places taken: 0/2")).toBeVisible({ timeout: TIMEOUT_MS });
  await choosePatient(dialog(), "Paula Patient");
  await button(dialog(), "Add").click();
  await expect(dialog().getByText("Places taken: 1/2")).toBeVisible({ timeout: TIMEOUT_MS });
  await choosePatient(dialog(), "Paula Patient");
  await button(dialog(), "Add").click();
  await expect(dialog().getByText(/already has a place/)).toBeVisible({ timeout: TIMEOUT_MS });
  await choosePatient(dialog(), "Peter Patient");
  await button(dialog(), "Add").click();
  await expect(dialog().getByText("Every place is taken.")).toBeVisible({ timeout: TIMEOUT_MS });
  await button(dialog(), "Remove Peter Patient").click();
  await expect(dialog().getByText("Places taken: 1/2")).toBeVisible({ timeout: TIMEOUT_MS });
  await page.keyboard.press("Escape");
  await expect(entries().filter({ hasText: "Yoga 1/2" })).toHaveCount(1);
});

test("clients book a place in a session online", async ({ browser }) => {
  const visitor = await startOnlineBooking(browser, slug, "Yoga");
  const time = visitor.getByTestId("booking-time").filter({ hasText: "Places left: 1" });
  await time.first().click();
  await fillDetails(visitor, clientEmail);
  await visitor.getByRole("button", { name: "Book appointment" }).click();
  await expect(visitor.getByText("Your appointment is booked")).toBeVisible({
    timeout: TIMEOUT_MS,
  });
  await visitor.context().close();
});

test("clients book online, choose again when a time is taken, and cancel by email", async ({
  browser,
}) => {
  const visitor = await startOnlineBooking(browser, slug, "Consultation");
  await visitor.getByTestId("booking-time").first().click();
  await visitor.getByRole("button", { name: "Book appointment" }).click();
  await expect(visitor.getByLabel("Given name")).toHaveAttribute("aria-invalid", "true");
  await fillDetails(visitor, clientEmail);

  // Someone else takes the same time first.
  const rival = await startOnlineBooking(browser, slug, "Consultation");
  await rival.getByTestId("booking-time").first().click();
  await fillDetails(rival, `rival-${run}@example.com`);
  await rival.getByRole("button", { name: "Book appointment" }).click();
  await expect(rival.getByText("Your appointment is booked")).toBeVisible({ timeout: TIMEOUT_MS });
  await rival.context().close();

  await visitor.getByRole("button", { name: "Book appointment" }).click();
  await expect(
    visitor.getByText("These are the nearest free times.", { exact: false }),
  ).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(visitor.getByLabel("Email")).toHaveValue(clientEmail);
  await visitor.getByRole("alert").getByTestId("booking-time").last().click();
  await visitor.getByRole("button", { name: "Book appointment" }).click();
  await expect(
    visitor.getByText(`We sent a confirmation to ${clientEmail}`, { exact: false }),
  ).toBeVisible({ timeout: TIMEOUT_MS });

  const link = await cancelLink(page, clientEmail);
  await visitor.goto(link);
  await expect(visitor.getByTestId("cancel-appointment-time")).toBeVisible();
  // Opening the link changes nothing: email scanners open links too.
  await visitor.reload();
  await visitor.getByTestId("cancel-appointment-submit").click();
  await visitor.goto(link);
  await expect(visitor.getByTestId("cancel-appointment-submit")).toHaveCount(0);
  await visitor.context().close();
});

test("a colleague books only on their own schedule and sees others as busy", async ({
  browser,
}) => {
  const invitation = await inviteUser(page, colleagueEmail, "member");
  const { context, page: colleague } = await createSessionContext(browser, page, colleagueEmail);
  await acceptInvitation(colleague, invitation);
  await page.reload();
  await makePractitioner(page, colleagueEmail, "Carl", "Colleague");
  await button(
    section("Weekly Hours").getByTestId("settings-row").filter({ hasText: COLLEAGUE }),
    "Edit hours",
  ).click();
  await button(dialog(), "Add hours on Monday").click();
  await button(dialog(), "Copy Monday to Tuesday–Friday").click();
  await button(dialog(), "Save").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  await button(
    section("Services").getByTestId("settings-row").filter({ hasText: "Consultation" }),
    "Edit",
  ).click();
  await dialog().getByRole("checkbox", { name: COLLEAGUE }).click();
  await button(dialog(), "Save").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  await openNextWeek(colleague);
  const shown = colleague.getByRole("combobox", { name: "Schedule shown" });
  await expect(shown).toContainText(COLLEAGUE);
  await expect(colleague.getByRole("button", { name: /^Book at/ }).first()).toBeVisible();
  await shown.click();
  await colleague.getByRole("option", { name: OWNER }).click();
  await expect(colleague.getByTestId("calendar-busy").first()).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(colleague.getByRole("button", { name: /^Book at/ })).toHaveCount(0);
  await expect(colleague.getByTestId("calendar-entry")).toHaveCount(0);
  await colleague.goto("/app/settings");
  await expect(colleague.getByTestId("settings-heading")).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(colleague.getByTestId("scheduling-settings")).toHaveCount(0);
  await context.close();

  // Clients can now choose between two practitioners, or anyone.
  const visitor = await startOnlineBooking(browser, slug, "Consultation");
  await expect(visitor.getByRole("button", { name: COLLEAGUE })).toBeVisible();
  await visitor.getByRole("button", { name: "Anyone available" }).click();
  await expect(visitor.getByTestId("booking-time").first()).toBeVisible({ timeout: TIMEOUT_MS });
  await visitor.context().close();
});

test("appointments of a removed practitioner are flagged, then moved or cancelled", async () => {
  const showColleague = async () => {
    await openNextWeek(page);
    await choose(page.locator("main"), "Schedule shown", COLLEAGUE);
  };
  for (const [weekday, patient] of [
    [4, "Paula Patient"],
    [5, "Peter Patient"],
  ] as const) {
    await showColleague();
    await clickFreeTime(page, weekday, "10:00");
    await choose(dialog(), "Service", /Consultation/);
    await choosePatient(dialog(), patient);
    await button(dialog(), "Book").click();
    await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  }

  await page.goto("/app/settings");
  const row = page.getByRole("row").filter({ hasText: colleagueEmail });
  await row.locator('[data-testid^="member-actions-"]').click();
  await page.locator('[data-testid^="member-remove-"]').click();
  const removal = page.getByTestId("remove-member-dialog");
  await removal.getByTestId("remove-member-patients-trigger").click();
  await page.getByTestId("remove-member-patients-option-unassigned").click();
  await removal.getByTestId("remove-member-confirm-button").click();
  await expect(removal).toBeHidden({ timeout: TIMEOUT_MS });

  await page.goto("/app/schedule");
  const warning = page.getByTestId("orphaned-appointments");
  await expect(warning).toContainText("Appointments without a practitioner", {
    timeout: TIMEOUT_MS,
  });
  const orphans = warning.getByRole("button", { name: new RegExp(COLLEAGUE) });
  await expect(orphans).toHaveCount(2);

  // Move the first one to the owner.
  await orphans.first().click();
  await expect(dialog()).toContainText(COLLEAGUE);
  await button(dialog(), "Move").click();
  await expect(dialog().getByRole("combobox", { name: "Practitioner" })).toContainText(OWNER);
  await button(dialog(), "10:00").click();
  await button(dialog(), "Move here").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  await expect(orphans).toHaveCount(1, { timeout: TIMEOUT_MS });

  // Cancel the other one.
  await orphans.click();
  await button(dialog(), "Cancel appointment").click();
  await button(dialog(), "Yes, cancel").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  await expect(warning).toHaveCount(0, { timeout: TIMEOUT_MS });

  await openNextWeek(page);
  await expect(entries().filter({ hasText: "Paula Patient" }).first()).toBeVisible({
    timeout: TIMEOUT_MS,
  });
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
  const { width } = (await dialog().boundingBox()) ?? { width: 0 };
  expect(width).toBeLessThanOrEqual(375);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
});
