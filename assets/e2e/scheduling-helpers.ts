import { type Browser, expect, type Locator, type Page } from "@playwright/test";

import { TIMEOUT_MS } from "./helpers";

export const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole("button", { name, exact: typeof name === "string" });

/** New organizations take the browser's time zone. This one changes its clocks. */
export const TIME_ZONE = "Europe/Madrid";

export const section = (page: Page, name: string) =>
  page.getByTestId("scheduling-settings").getByRole("region", { name });

/** A day's column (1 is Monday) in the week shown. */
export const weekday = (page: Page, day: number) =>
  page
    .getByTestId("calendar-grid")
    .getByRole("region")
    .nth(day - 1);

/** Makes changes in an open dialog, saves, and waits until it closes. */
export async function saveDialog(page: Page, change: (dialog: Locator) => Promise<void>) {
  const dialog = page.getByRole("dialog");
  await change(dialog);
  await button(dialog, "Save").click();
  await expect(dialog).toBeHidden({ timeout: TIMEOUT_MS });
}

export async function editService(
  page: Page,
  name: string,
  change: (dialog: Locator) => Promise<void>,
) {
  await page.goto("/app/settings");
  const row = section(page, "Services").getByTestId("settings-row").filter({ hasText: name });
  await button(row, "Edit").click();
  await saveDialog(page, change);
}

/** Opens next week, which is always in the future, on the owner's schedule. */
export async function openNextWeek(target: Page) {
  await target.goto("/app/schedule");
  await target.getByRole("button", { name: "Week", exact: true }).click();
  await target.getByRole("button", { name: "Next", exact: true }).click();
  await expect(target.getByTestId("calendar-grid")).toBeVisible({ timeout: TIMEOUT_MS });
}

/** The first page of the public booking flow up to the choice of a time. */
export async function startOnlineBooking(browser: Browser, slug: string, service: string) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const visitor = await context.newPage();
  await visitor.goto(`/book/${slug}`);
  await visitor.getByRole("button", { name: new RegExp(`^${service}`) }).click();
  return visitor;
}

export async function fillDetails(visitor: Page, email: string, name = "Clara Client") {
  const [givenName = "", familyName = ""] = name.split(" ");
  await visitor.getByLabel("Given name").fill(givenName);
  await visitor.getByLabel("Family name").fill(familyName);
  await visitor.getByLabel("Email").fill(email);
}

export async function submitOnlineBooking(visitor: Page) {
  await visitor.getByRole("button", { name: "Book appointment" }).click();
  await expect(visitor.getByText("Your appointment is booked")).toBeVisible({
    timeout: TIMEOUT_MS,
  });
}

interface Mail {
  to: string[];
  subject: string;
  text_body: string | null;
}

/** The emails to a client in the development mailbox, newest first. */
export async function mailsTo(page: Page, email: string): Promise<Mail[]> {
  const response = await page.request.get("/dev/mailbox/json");
  const { data } = (await response.json()) as { data: Mail[] };
  return data.filter((mail) => mail.to.join().includes(email));
}

/** The cancel link in the newest email to a client, from the development mailbox. */
export async function cancelLink(page: Page, email: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const mails = await mailsTo(page, email);
        link = mails
          // The plain text part wraps links in parentheses.
          .map((mail) => mail.text_body?.match(/https?:[^\s()]+\/booking\/cancel[^\s()]+/)?.[0])
          .find(Boolean);
        return link;
      },
      { timeout: 30_000 },
    )
    .toBeTruthy();
  return link ?? "";
}

export async function choose(scope: Locator, label: string, option: string | RegExp) {
  await scope.getByRole("combobox", { name: label }).click();
  await scope.page().getByRole("option", { name: option }).first().click();
}

/** Schedules a group session without clients. */
export async function bookYoga(dialog: Locator) {
  await choose(dialog, "Service", /Yoga/);
  await button(dialog, "Book").click();
  await expect(dialog).toBeHidden({ timeout: TIMEOUT_MS });
}

export async function cancelAppointment(dialog: Locator) {
  await button(dialog, "Cancel appointment").click();
  await button(dialog, "Yes, cancel").click();
}

export async function repeat(dialog: Locator, times: string) {
  await dialog.getByRole("checkbox", { name: "Repeat" }).click();
  await dialog.getByLabel("How many times").fill(times);
}

export async function choosePatient(scope: Locator, name: string) {
  await scope.getByRole("combobox", { name: "Patient" }).fill(name);
  await scope.page().getByRole("option", { name }).click();
}

/** Clicks a free time on a weekday (1 is Monday) of the week shown. */
export async function clickFreeTime(page: Page, day: number, time: string) {
  await button(weekday(page, day), new RegExp(`^Book at ${time}`)).click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

export async function expectToast(page: Page, text: string) {
  await expect(page.getByText(text, { exact: true }).last()).toBeVisible({ timeout: TIMEOUT_MS });
}

/** A weekday (1 is Monday) of next week, as the date picker shows it. */
export function nextWeekDate(weekday: number, timeZone: string): string {
  const [year = 0, month = 1, day = 1] = new Intl.DateTimeFormat("en-CA", { timeZone })
    .format(new Date())
    .split("-")
    .map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) + 6 + weekday);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
