import { expect, type Page, test } from "@playwright/test";

import { openPatientDetail, TIMEOUT_MS } from "./helpers";
import {
  button,
  cancelAppointment,
  createSchedulingOrg,
  editService,
  emailedLink,
  fillDetails,
  section,
  startOnlineBooking,
  submitOnlineBooking,
} from "./scheduling-helpers";

test.describe.configure({ mode: "serial", timeout: 120_000 });

const run = Date.now();
const clientEmail = `online-client-${run}@example.com`;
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
