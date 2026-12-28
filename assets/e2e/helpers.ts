import { type Browser, type BrowserContext, expect, type Page } from "@playwright/test";

import {
  devPlaywrightEnsureUser,
  devPlaywrightInvitationCode,
  devPlaywrightSession,
  getPlaywrightE2EEnv,
} from "./playwright-session";

export const TIMEOUT_MS = 10_000;

/**
 * Reassign list uses sortPractitionersByGivenNameAsc (given name A→Z).
 * This suite uses practitioners "Manager …" and "Member …", so indices are stable.
 */
export enum ReassignPractitionerSortIndex {
  First = 0,
  Second = 1,
}

/**
 * Pending invitations open a modal that blocks the rest of the UI; reject so flows can continue.
 */
export async function dismissOrganizationInvitationIfPresent(page: Page) {
  const rejectButton = page.getByTestId("invitation-reject-button");
  try {
    await rejectButton.waitFor({ state: "visible", timeout: TIMEOUT_MS });
  } catch {
    return;
  }
  await rejectButton.click();
  await expect(rejectButton).not.toBeVisible({ timeout: TIMEOUT_MS });
}

/** Clicks the visible practitioner row label in the reassign dialog (not the hidden Base UI checkbox input). */
export async function selectPractitionerInReassignDialog(
  page: Page,
  sortedListIndex: ReassignPractitionerSortIndex,
): Promise<void> {
  const dialog = page.getByTestId("reassign-dialog");
  await expect(dialog).toBeVisible({ timeout: TIMEOUT_MS });
  await dialog
    .locator('[data-testid^="reassign-practitioner-label-"]')
    .nth(sortedListIndex)
    .click();
}

/** Signs in as a dev user, creating it when needed. */
export async function bootstrapSession(page: Page, email: string) {
  const { baseURL, secret } = getPlaywrightE2EEnv();

  await devPlaywrightEnsureUser(page.request, { baseURL, secret, email });
  await devPlaywrightSession(page.request, { baseURL, secret, email });
}

/** Creates an organization with one subscription plan and selects it. */
export async function createOrg(page: Page, name: string) {
  await page.goto("/app/settings");

  const createButton = page.getByTestId("no-org-create-organization-button");
  await Promise.race([
    expect(createButton).toBeVisible({ timeout: TIMEOUT_MS }),
    expect(page.getByTestId("settings-heading")).toBeVisible({ timeout: TIMEOUT_MS }),
  ]);

  if (await createButton.isVisible()) {
    await createButton.click();
  } else {
    await page.getByTestId("org-selector-trigger").click();
    await page.getByTestId("org-selector-create-button").click();
  }

  const dialog = page.getByTestId("create-org-dialog");
  await dialog.getByTestId("create-org-name-input").fill(name);
  await dialog.getByTestId("create-org-next-button").click();
  await dialog.getByTestId("create-org-plan-name-input").fill("Monthly");
  await dialog.getByTestId("create-org-plan-duration-value-input").fill("1");
  await dialog.getByTestId("create-org-plan-duration-unit-trigger").click();
  await page.getByRole("option").first().click();
  await dialog.getByTestId("create-org-add-plan-button").click();
  await dialog.getByTestId("create-org-finish-button").click();

  await expect(page.getByTestId("toast-organization-created")).toBeVisible({
    timeout: TIMEOUT_MS,
  });
}

/** Onboards a patient with only a name, skipping the optional steps. */
export async function createPatient(page: Page, fullName: string) {
  const [givenName, familyName] = fullName.split(" ");

  await page.goto("/app/patients");
  await page.getByTestId("patients-new-button-header").click();
  const dialog = page.getByTestId("patient-onboarding-dialog");
  await dialog.getByTestId("onboarding-given-name-input").fill(givenName);
  await dialog.getByTestId("onboarding-family-name-input").fill(familyName);
  await dialog.getByTestId("onboarding-next-button").click();
  for (let i = 0; i < 7; i += 1) {
    await dialog.getByTestId("onboarding-next-button").click();
  }
  await dialog.getByTestId("onboarding-finish-button").click();

  await expect(page.getByTestId("toast-patient-onboarding-complete")).toBeVisible({
    timeout: TIMEOUT_MS,
  });
}

export async function openPatientDetail(page: Page, fullName: string) {
  await page.goto("/app/patients");
  const rowName = page.getByRole("table").getByText(fullName, { exact: true }).first();
  await expect(rowName).toBeVisible({ timeout: TIMEOUT_MS });
  await rowName.click();
}

/** Opens a second browser context signed in as `email`, creating the user when needed. */
export async function createSessionContext(
  browser: Browser,
  page: Page,
  email: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const { baseURL, secret } = getPlaywrightE2EEnv();
  const request = page.request;
  await devPlaywrightEnsureUser(request, { baseURL, secret, email });

  const context = await browser.newContext();
  const nextPage = await context.newPage();
  await devPlaywrightSession(nextPage.request, { baseURL, secret, email });
  return { context, page: nextPage };
}

export interface SharedInvitation {
  url: string;
  code: string;
}

export async function inviteUser(
  page: Page,
  email: string,
  role: "manager" | "member",
): Promise<SharedInvitation> {
  const { baseURL, secret } = getPlaywrightE2EEnv();

  await page.goto("/app/settings?tab=members");
  await expect(page.getByTestId("settings-heading")).toBeVisible({
    timeout: TIMEOUT_MS,
  });
  await page.getByTestId("settings-invite-member-button").click();
  const dialog = page.getByTestId("invite-member-dialog");
  await expect(dialog).toBeVisible({ timeout: TIMEOUT_MS });
  await dialog.getByTestId("invite-member-email-input").fill(email);
  if (role === "manager") {
    await dialog.getByTestId("invite-member-role-trigger").click();
    await page.getByTestId("invite-member-role-option-power_user").click();
  }
  await dialog.getByTestId("invite-member-submit-button").click();

  // The result step shows the link and code to share by hand.
  const linkInput = dialog.getByTestId("invitation-link-input");
  await expect(linkInput).toBeVisible({ timeout: TIMEOUT_MS });
  const url = await linkInput.inputValue();
  const code = await dialog.getByTestId("invitation-code-value").inputValue();
  expect(code).toBe(await devPlaywrightInvitationCode(page.request, { baseURL, secret, email }));
  expect(url).toContain(`/app?inviteCode=${code}`);

  await dialog.getByTestId("invite-member-close-button").click();
  await expect(dialog).toBeHidden({ timeout: TIMEOUT_MS });
  await expect(page.getByRole("row").filter({ hasText: email })).toBeVisible({
    timeout: TIMEOUT_MS,
  });
  return { url, code };
}

export async function acceptInvitation(page: Page, invitation: SharedInvitation) {
  await page.goto(invitation.url);
  const inviteCode = invitation.code;

  const invitationCodeInput = page.getByTestId("invitation-code-input");
  const acceptButton = page.getByTestId("invitation-accept-button");
  await expect(invitationCodeInput).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(invitationCodeInput).toHaveValue(inviteCode, {
    timeout: TIMEOUT_MS,
  });
  await expect(acceptButton).toBeVisible({ timeout: TIMEOUT_MS });

  await acceptButton.click();

  await expect(acceptButton).not.toBeVisible({
    timeout: TIMEOUT_MS,
  });
  await expect(page).not.toHaveURL(/inviteCode=/, { timeout: TIMEOUT_MS });
}

export async function makePractitioner(
  page: Page,
  email: string,
  givenName: string,
  familyName: string,
) {
  const row = page.getByRole("row").filter({ hasText: email });
  await row.locator('[data-testid^="member-actions-"]').first().click();
  await page.locator('[data-testid^="member-make-practitioner-"]').first().click();
  const dialog = page.getByTestId("make-practitioner-dialog");
  await expect(dialog).toBeVisible({
    timeout: TIMEOUT_MS,
  });
  await dialog.getByTestId("make-practitioner-given-name-input").fill(givenName);
  await dialog.getByTestId("make-practitioner-family-name-input").fill(familyName);
  await dialog.getByTestId("make-practitioner-submit-button").click();
  await expect(dialog).toBeHidden({ timeout: TIMEOUT_MS });
}
