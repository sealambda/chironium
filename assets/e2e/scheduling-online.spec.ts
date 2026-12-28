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
  createSchedulingOrg,
  editService,
  emailedLink,
  fillDetails,
  saveDialog,
  section,
  startOnlineBooking,
  submitOnlineBooking,
} from "./scheduling-helpers";

test.describe.configure({ mode: "serial", timeout: 120_000 });

const run = Date.now();
const clientEmail = `online-client-${run}@example.com`;
const colleagueEmail = `online-colleague-${run}@example.com`;
const COLLEAGUE = "Carl Colleague";
const VIDEO_LINK = "https://zoom.example.com/j/1234567890";

let page: Page;
let slug: string;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  ({ page, slug } = await createSchedulingOrg(
    browser,
    `Schedule online ${run}`,
    `schedule-online-owner-${run}@example.com`,
    [],
  ));
});

test.afterAll(async () => {
  await page.context().close();
});

test("the owner makes a service online, with a video link", async () => {
  await editService(page, "Consultation", async (dialog) => {
    await button(dialog, "Online").click();
    await expect(button(dialog, "Save")).toBeDisabled();
    const link = dialog.getByLabel("Video link of Olga Owner");
    await link.fill("zoom.example.com/j/1234567890");
    await expect(dialog.getByText("Enter a link that starts with https://.")).toBeVisible();
    await expect(button(dialog, "Save")).toBeDisabled();
    await link.fill(VIDEO_LINK);
  });
  await expect(section(page, "Services")).toContainText("60 min · Online · Olga Owner");

  await editService(page, "Consultation", async (dialog) => {
    await expect(dialog.getByLabel("Video link of Olga Owner")).toHaveValue(VIDEO_LINK);
  });
});

test("a client books online, and joins from the email until it is cancelled", async ({
  browser,
}) => {
  const visitor = await startOnlineBooking(browser, slug, "Consultation.*Online");
  await visitor.getByTestId("booking-time").first().click();
  await fillDetails(visitor, clientEmail);
  await submitOnlineBooking(visitor);
  await expect(
    visitor.getByText("Use the button in the email to join.", { exact: false }),
  ).toBeVisible();

  const link = await emailedLink(page, clientEmail, "join");
  const opened = await visitor.request.get(link, { maxRedirects: 0 });
  expect(opened.status()).toBe(302);
  expect(opened.headers().location).toBe(VIDEO_LINK);

  // Staff join from the appointment.
  await openPatientDetail(page, "Clara Client");
  const appointments = page.getByTestId("patient-appointments");
  await appointments.getByRole("button", { name: /Consultation/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("link", { name: "Join online" })).toHaveAttribute(
    "href",
    VIDEO_LINK,
  );

  // The appointment stays online when the service changes to in person.
  await editService(page, "Consultation", async () => {
    await button(dialog, "In person").click();
  });
  await openPatientDetail(page, "Clara Client");
  await appointments.getByRole("button", { name: /Consultation/ }).click();
  await expect(dialog.getByRole("link", { name: "Join online" })).toBeVisible();
  await cancelAppointment(dialog);
  await expect(dialog).toBeHidden({ timeout: TIMEOUT_MS });

  await visitor.goto(link);
  await expect(visitor.getByText("This appointment was cancelled")).toBeVisible();
  await visitor.context().close();
});

test("a practitioner who returns needs a video link before clients can book them", async ({
  browser,
}) => {
  const dialog = page.getByRole("dialog");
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
  await saveDialog(page, () => button(dialog, "Add hours on Monday").click());
  await editService(page, "Consultation", () =>
    dialog.getByRole("checkbox", { name: COLLEAGUE }).click(),
  );

  // They leave, and the service goes online while they are away.
  const member = page.getByRole("row").filter({ hasText: colleagueEmail });
  const leave = async () => {
    await page.goto("/app/settings?tab=members");
    await member.locator('[data-testid^="member-actions-"]').click();
    await page.locator('[data-testid^="member-remove-"]').click();
    await page.getByTestId("remove-member-confirm-button").click();
    await expect(member).toHaveCount(0, { timeout: TIMEOUT_MS });
  };
  await leave();
  await editService(page, "Consultation", async () => {
    await expect(dialog.getByRole("checkbox", { name: COLLEAGUE })).toHaveCount(0);
    await button(dialog, "Online").click();
  });

  // They come back with their old record.
  await page.goto("/app/settings?tab=members");
  await page.getByTestId("settings-invite-member-button").click();
  await dialog.getByTestId("invite-member-email-input").fill(colleagueEmail);
  await dialog.getByTestId("invite-member-practitioner-checkbox").click();
  await dialog.getByTestId("returning-practitioner-trigger").click();
  await page.getByRole("option", { name: `${COLLEAGUE} (returning)` }).click();
  await expect(dialog.getByText("Once they accept", { exact: false })).toBeVisible();
  await dialog.getByTestId("invite-member-submit-button").click();
  const url = await dialog.getByTestId("invitation-link-input").inputValue();
  const code = await dialog.getByTestId("invitation-code-value").inputValue();
  await acceptInvitation(colleague, { url, code });

  await page.goto("/app/settings?tab=scheduling");
  const service = section(page, "Services")
    .getByTestId("settings-row")
    .filter({ hasText: "Consultation" });
  const warning = service.getByText(`Video link missing: ${COLLEAGUE}`, { exact: false });
  await expect(warning).toBeVisible({ timeout: TIMEOUT_MS });

  // With one practitioner on offer, clients go straight to the times.
  const before = await startOnlineBooking(browser, slug, "Consultation.*Online");
  await expect(before.getByTestId("booking-time").first()).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(before.getByRole("button", { name: COLLEAGUE })).toHaveCount(0);
  await before.context().close();

  await editService(page, "Consultation", async () => {
    await expect(button(dialog, "Save")).toBeDisabled();
    await dialog.getByLabel(`Video link of ${COLLEAGUE}`).fill("https://meet.example.com/carl");
  });
  await expect(warning).toHaveCount(0);
  const after = await startOnlineBooking(browser, slug, "Consultation.*Online");
  await after.getByRole("button", { name: COLLEAGUE }).click();
  await expect(after.getByTestId("booking-time").first()).toBeVisible({ timeout: TIMEOUT_MS });
  await after.context().close();

  // They leave again, and this time come back as a member first.
  await leave();
  await acceptInvitation(colleague, await inviteUser(page, colleagueEmail, "member"));
  await context.close();
  await page.goto("/app/settings?tab=scheduling");
  const hours = section(page, "Weekly hours").getByTestId("settings-row");
  await expect(hours).toHaveCount(1, { timeout: TIMEOUT_MS });
  await page.goto("/app/settings?tab=members");
  await member.locator('[data-testid^="member-actions-"]').click();
  await page.locator('[data-testid^="member-make-practitioner-"]').click();
  await dialog.getByTestId("returning-practitioner-trigger").click();
  await page.getByRole("option", { name: `${COLLEAGUE} (returning)` }).click();
  await dialog.getByTestId("make-practitioner-submit-button").click();
  await expect(dialog).toBeHidden({ timeout: TIMEOUT_MS });
  await page.getByRole("link", { name: "Scheduling", exact: true }).click();
  await expect(hours.filter({ hasText: COLLEAGUE })).toContainText("Mon 09:00", {
    timeout: TIMEOUT_MS,
  });
});
