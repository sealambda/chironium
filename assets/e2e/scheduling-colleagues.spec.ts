import { expect, type Page, test } from "@playwright/test";

import {
  acceptInvitation,
  createSessionContext,
  inviteUser,
  makePractitioner,
  openPatientDetail,
  TIMEOUT_MS,
} from "./helpers";
import {
  button,
  cancelAppointment,
  choose,
  choosePatient,
  clickFreeTime,
  createSchedulingOrg,
  editService,
  nextWeekDate,
  openNextWeek,
  repeat,
  saveDialog,
  section,
  startOnlineBooking,
  TIME_ZONE,
  weekday,
} from "./scheduling-helpers";

// Two practitioners in one organization: what each can do, and what happens when one leaves.
test.describe.configure({ mode: "serial", timeout: 120_000 });

const run = Date.now();
const orgName = `Schedule colleagues ${run}`;
const ownerEmail = `schedule-colleagues-owner-${run}@example.com`;
const colleagueEmail = `schedule-colleague-${run}@example.com`;
const OWNER = "Olga Owner";
const COLLEAGUE = "Carl Colleague";

let page: Page;
let slug: string;

const dialog = () => page.getByRole("dialog");
const entries = () => page.getByTestId("calendar-entry");

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const patients = ["Paula Patient", "Peter Patient"];
  ({ page, slug } = await createSchedulingOrg(browser, orgName, ownerEmail, patients));
});

test.afterAll(async () => {
  await page.context().close();
});

test("a colleague books only on their own schedule and sees others as busy", async ({
  browser,
}) => {
  await openNextWeek(page);
  await clickFreeTime(page, 1, "10:00");
  await choose(dialog(), "Service", /Consultation/);
  await choosePatient(dialog(), "Peter Patient");
  await button(dialog(), "Book").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  const invitation = await inviteUser(page, colleagueEmail, "member");
  const { context, page: colleague } = await createSessionContext(browser, page, colleagueEmail);
  await acceptInvitation(colleague, invitation);
  await page.goto("/app/settings?tab=members");
  await makePractitioner(page, colleagueEmail, "Carl", "Colleague");
  await page.getByRole("link", { name: "Scheduling", exact: true }).click();
  await button(
    section(page, "Weekly hours").getByTestId("settings-row").filter({ hasText: COLLEAGUE }),
    "Edit hours",
  ).click();
  await saveDialog(page, async () => {
    await button(dialog(), "Add hours on Monday").click();
    await button(dialog(), "Copy Monday to Tuesday–Friday").click();
  });
  await editService(page, "Consultation", () =>
    dialog().getByRole("checkbox", { name: COLLEAGUE }).click(),
  );

  await openNextWeek(colleague);
  const shown = colleague.getByRole("combobox", { name: "Schedule shown" });
  await expect(shown).toContainText(COLLEAGUE);
  await expect(colleague.getByRole("button", { name: /^Book at/ }).first()).toBeVisible();
  await shown.click();
  await colleague.getByRole("option", { name: OWNER }).click();
  await expect(colleague.getByTestId("calendar-busy").first()).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(colleague.getByRole("button", { name: /^Book at/ })).toHaveCount(0);
  await expect(colleague.getByTestId("calendar-entry")).toHaveCount(0);
  await expect(button(colleague, "Book")).toBeDisabled();
  await colleague.setViewportSize({ width: 320, height: 680 });
  await expect(button(colleague, "Book")).toBeDisabled();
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

test("a series stays with one practitioner, and a colleague can't change the others' part", async ({
  browser,
}) => {
  const thursday = weekday(page, 4).getByTestId("calendar-entry").filter({ hasText: "11:00" });
  const show = (name: string) => choose(page.locator("main"), "Schedule shown", name);

  // The owner has an appointment that day, so the series goes to the colleague.
  await openNextWeek(page);
  await button(page, "Day").click();
  await expect(page.getByRole("combobox", { name: "Schedule shown" })).toContainText(
    "All practitioners",
  );
  await show(OWNER);
  await button(page, "Week").click();
  await expect(page.getByRole("combobox", { name: "Schedule shown" })).toContainText(OWNER);
  await clickFreeTime(page, 4, "09:00");
  await choose(dialog(), "Service", /Consultation/);
  await choosePatient(dialog(), "Peter Patient");
  await button(dialog(), "Book").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  await button(page.locator("main"), "Book").click();
  await choose(dialog(), "Service", /Consultation/);
  await expect(dialog().getByRole("combobox", { name: "Practitioner" })).toContainText(OWNER);
  await choose(dialog(), "Practitioner", "Anyone available");
  await choosePatient(dialog(), "Paula Patient");
  await dialog().getByTestId("free-time-date").fill(nextWeekDate(4, TIME_ZONE));
  await button(dialog(), "11:00").click();
  await repeat(dialog(), "2");
  await dialog().getByLabel("Repeat every (weeks)").fill("13");
  await expect(dialog().getByText(/^Enter from 1 to 12 weeks/)).toBeVisible();
  await dialog().getByLabel("Repeat every (weeks)").fill("1");
  await expect(dialog().getByText(/^Every appointment will be with/)).toContainText(COLLEAGUE);
  await button(dialog(), "Book 2 appointments").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  // The owner takes over the second one.
  await show(COLLEAGUE);
  await expect(thursday).toHaveCount(1, { timeout: TIMEOUT_MS });
  await button(page, "Next").click();
  await thursday.click();
  await button(dialog(), "Move").click();
  await choose(dialog(), "Practitioner", OWNER);
  await button(dialog(), "11:00").click();
  await button(dialog(), "Move here").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  const { context, page: colleague } = await createSessionContext(browser, page, colleagueEmail);
  await openNextWeek(colleague);
  const opened = colleague.getByRole("dialog");
  await colleague.getByTestId("calendar-entry").filter({ hasText: "11:00" }).click();
  await button(opened, "Cancel appointment").click();
  await button(opened, "This and all later ones").click();
  await expect(button(opened, /^Cancel appointments/)).toBeDisabled();
  await expect(opened.getByText(/is with a colleague/)).toBeVisible({ timeout: TIMEOUT_MS });
  await button(opened, "Only this one").click();
  await button(opened, "Yes, cancel").click();
  await expect(opened).toBeHidden({ timeout: TIMEOUT_MS });
  await context.close();

  // The patient page names who the appointment is with now.
  await openPatientDetail(page, "Paula Patient");
  const moved = page
    .getByTestId("patient-appointments")
    .getByRole("listitem")
    .filter({ hasText: "11:00" })
    .filter({ hasText: OWNER });
  await expect(moved).toHaveCount(1, { timeout: TIMEOUT_MS });
  await moved.getByRole("button").click();
  await cancelAppointment(dialog());
  await page
    .getByTestId("patient-appointments")
    .getByRole("button", { name: /^Cancelled/ })
    .click();
  await expect(moved.getByRole("button")).toHaveAccessibleName(/Cancelled/, {
    timeout: TIMEOUT_MS,
  });
  await moved.getByRole("button").click();
  await expect(dialog().getByText("Cancelled", { exact: true })).toHaveCount(1);
  await page.keyboard.press("Escape");
});

test("appointments of a removed practitioner are flagged, then moved or cancelled", async () => {
  const showColleague = async () => {
    await openNextWeek(page);
    await choose(page.locator("main"), "Schedule shown", COLLEAGUE);
  };
  for (const [day, patient] of [
    [4, "Paula Patient"],
    [5, "Peter Patient"],
  ] as const) {
    await showColleague();
    await clickFreeTime(page, day, "10:00");
    await choose(dialog(), "Service", /Consultation/);
    await choosePatient(dialog(), patient);
    await button(dialog(), "Book").click();
    await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  }

  await page.goto("/app/settings?tab=members");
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
  await expect(warning).toContainText("Appointments to reschedule", {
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
  await cancelAppointment(dialog());
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  await expect(warning).toHaveCount(0, { timeout: TIMEOUT_MS });

  await openNextWeek(page);
  await expect(entries().filter({ hasText: "Paula Patient" }).first()).toBeVisible({
    timeout: TIMEOUT_MS,
  });
});

test("a deleted room is named where it still matters, and forgotten where it doesn't", async () => {
  const rooms = section(page, "Resources");
  const closures = section(page, "Closures and time off");
  await page.goto("/app/settings?tab=scheduling");
  await button(rooms, "Add resource").click();
  await saveDialog(page, () => dialog().getByLabel("Name", { exact: true }).fill("Blue Room"));

  // A room alone can't be booked, and the form says so.
  await button(section(page, "Services"), "Add service").click();
  await saveDialog(page, async () => {
    await dialog().getByLabel("Service name").fill("Massage");
    await dialog().getByRole("checkbox", { name: "Blue Room" }).click();
    await expect(dialog().getByText(/^Choose at least one practitioner/)).toBeVisible();
    await dialog().getByRole("checkbox", { name: OWNER }).click();
    await expect(dialog().getByText(/^Choose at least one practitioner/)).toHaveCount(0);
  });
  await openNextWeek(page);
  await clickFreeTime(page, 5, "09:00");
  await choose(dialog(), "Service", /Massage/);
  await choosePatient(dialog(), "Peter Patient");
  await button(dialog(), "Book").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });

  await page.goto("/app/settings?tab=scheduling");
  await button(closures, "Add closure").click();
  await saveDialog(page, () => choose(dialog(), "Who or what is off", "Blue Room"));
  await expect(closures).toContainText("Blue Room");
  await button(
    rooms.getByTestId("settings-row").filter({ hasText: "Blue Room" }),
    "Delete",
  ).click();
  await button(page.getByRole("alertdialog"), "Delete").click();
  await expect(closures).toContainText("No upcoming closures.", { timeout: TIMEOUT_MS });

  await page.goto("/app/schedule");
  const warning = page.getByTestId("orphaned-appointments");
  await warning.getByRole("button", { name: /Blue Room/ }).click();
  await button(dialog(), "Move").click();
  await button(dialog(), "10:00").click();
  await button(dialog(), "Move here").click();
  await expect(dialog()).toBeHidden({ timeout: TIMEOUT_MS });
  await expect(warning).toHaveCount(0, { timeout: TIMEOUT_MS });
});
