import { type Browser, expect, type Locator, type Page } from "@playwright/test";

import { TIMEOUT_MS } from "./helpers";

export const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole("button", { name, exact: typeof name === "string" });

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

export async function fillDetails(visitor: Page, email: string) {
  await visitor.getByLabel("Given name").fill("Clara");
  await visitor.getByLabel("Family name").fill("Client");
  await visitor.getByLabel("Email").fill(email);
}

/** The cancel link in the newest email to a client, from the development mailbox. */
export async function cancelLink(page: Page, email: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await page.request.get("/dev/mailbox/json");
        const { data } = (await response.json()) as {
          data: { to: string[]; text_body: string | null }[];
        };
        const mails = data.filter((mail) => mail.to.join().includes(email));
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

export async function choosePatient(scope: Locator, name: string) {
  await scope.getByRole("combobox", { name: "Patient" }).fill(name);
  await scope.page().getByRole("option", { name }).click();
}

/** Clicks a free time on a weekday (1 is Monday) of the week shown. */
export async function clickFreeTime(page: Page, weekday: number, time: string) {
  const column = page
    .getByTestId("calendar-grid")
    .getByRole("region")
    .nth(weekday - 1);
  await button(column, new RegExp(`^Book at ${time}`)).click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

export async function expectToast(page: Page, text: string) {
  await expect(page.getByText(text, { exact: true }).last()).toBeVisible({ timeout: TIMEOUT_MS });
}
