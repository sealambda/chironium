import { expect, type Page, type Request, test } from "@playwright/test";

import {
  acceptInvitation,
  createOrg,
  createPatient,
  createSessionContext,
  inviteUser,
  makePractitioner,
  ReassignPractitionerSortIndex,
  selectPractitionerInReassignDialog,
  TIMEOUT_MS,
} from "./helpers";

const PATIENT = "Paula Patient";

function patientInTable(page: Page) {
  return page.getByRole("table").getByText(PATIENT, { exact: true }).first();
}

function memberRow(page: Page, email: string) {
  return page.getByRole("row").filter({ hasText: email });
}

/** Opens the page the member already has loaded on another section, as a click would. */
async function openSettingsFromNavigation(page: Page) {
  await page.getByRole("navigation").locator('a[href="/app/settings"]').first().click();
}

/** Returns the GraphQL operations the page sends while `action` runs. */
async function recordOperations(page: Page, action: () => Promise<void>): Promise<string[]> {
  const operations: string[] = [];
  const record = (request: Request) => {
    if (request.url().endsWith("/gql")) {
      operations.push(request.postDataJSON()?.operationName ?? "unnamed");
    }
  };

  page.on("request", record);
  await action();
  page.off("request", record);
  return operations;
}

async function openRemoveDialog(page: Page, email: string) {
  await page.goto("/app/settings?tab=members");
  await memberRow(page, email).locator('[data-testid^="member-actions-"]').click();
  await page.locator('[data-testid^="member-remove-"]').click();

  const dialog = page.getByTestId("remove-member-dialog");
  await expect(dialog).toBeVisible({ timeout: TIMEOUT_MS });
  return dialog;
}

test("removing a practitioner moves their patients and ends their access", async ({
  browser,
  page,
}) => {
  test.setTimeout(180_000);

  const runId = Date.now().toString();
  const orgName = `E2E Removal ${runId}`;
  const otherOrgName = `E2E Other ${runId}`;
  const leavingEmail = `e2e-leaving-${runId}@local.test`;
  const successorEmail = `e2e-successor-${runId}@local.test`;

  await createOrg(page, orgName);
  const leavingInvitation = await inviteUser(page, leavingEmail, "member");
  const successorInvitation = await inviteUser(page, successorEmail, "member");

  const leaving = await createSessionContext(browser, page, leavingEmail);
  await acceptInvitation(leaving.page, leavingInvitation);
  const successor = await createSessionContext(browser, page, successorEmail);
  await acceptInvitation(successor.page, successorInvitation);

  await page.goto("/app/settings?tab=members");
  await makePractitioner(page, leavingEmail, "Leaving", "Practitioner");
  await makePractitioner(page, successorEmail, "Successor", "Practitioner");

  // "Leaving" sorts before "Successor" in the reassign list.
  await createPatient(page, PATIENT);
  await page.goto("/app/patients");
  await page.getByTestId("patients-select-all-checkbox").click();
  await page.getByTestId("patients-reassign-button").click();
  await selectPractitionerInReassignDialog(page, ReassignPractitionerSortIndex.First);
  await page.getByTestId("reassign-apply-button").click();
  await expect(page.getByTestId("reassign-dialog")).toBeHidden({ timeout: TIMEOUT_MS });

  // The leaving member also owns another organization, and is working in the first one.
  await createOrg(leaving.page, otherOrgName);
  await leaving.page.getByTestId("org-selector-trigger").click();
  await leaving.page
    .locator('[data-testid^="org-selector-item-"]')
    .filter({ hasText: orgName })
    .click();
  await leaving.page.goto("/app/patients");
  await expect(patientInTable(leaving.page)).toBeVisible({ timeout: TIMEOUT_MS });
  await successor.page.goto("/app/patients");
  await expect(successor.page.getByTestId("patients-heading")).toBeVisible({ timeout: TIMEOUT_MS });
  await expect(patientInTable(successor.page)).not.toBeVisible();

  await test.step("remove the practitioner and reassign their patient", async () => {
    const dialog = await openRemoveDialog(page, leavingEmail);
    const confirm = dialog.getByTestId("remove-member-confirm-button");

    // The manager must decide what happens to the one assigned patient first.
    await expect(dialog.getByText(/\(1\)/)).toBeVisible({ timeout: TIMEOUT_MS });
    await expect(confirm).toBeDisabled();

    await dialog.getByTestId("remove-member-patients-trigger").click();
    await page.getByRole("option", { name: /Successor Practitioner/ }).click();

    const operations = await recordOperations(page, async () => {
      await confirm.click();
      await expect(dialog).toBeHidden({ timeout: TIMEOUT_MS });
      await expect(memberRow(page, leavingEmail)).toHaveCount(0, { timeout: TIMEOUT_MS });
    });

    // The server moves the patients, so the browser sends the removal and nothing per patient.
    expect(operations.filter((name) => name === "RemoveOrganizationMember")).toHaveLength(1);
    expect(operations.filter((name) => name.includes("CareTeam"))).toEqual([]);
  });

  await test.step("the removed member lands on their other organization", async () => {
    // Their page is still open on the organization; the next request is refused.
    await openSettingsFromNavigation(leaving.page);
    await expect(leaving.page.getByRole("navigation").getByText(otherOrgName)).toBeVisible({
      timeout: TIMEOUT_MS,
    });
    await expect(
      leaving.page.getByRole("main").getByText(otherOrgName, { exact: true }),
    ).toBeVisible({ timeout: TIMEOUT_MS });
  });

  await test.step("the successor now sees the patient", async () => {
    await successor.page.goto("/app/patients");
    await expect(patientInTable(successor.page)).toBeVisible({ timeout: TIMEOUT_MS });
  });

  await test.step("remove the successor and leave the patient unassigned", async () => {
    const dialog = await openRemoveDialog(page, successorEmail);

    await dialog.getByTestId("remove-member-patients-trigger").click();
    // The practitioner removed earlier is inactive, so nobody is left to take over.
    await expect(page.getByRole("option")).toHaveCount(1);
    await page.getByTestId("remove-member-patients-option-unassigned").click();
    await dialog.getByTestId("remove-member-confirm-button").click();
    await expect(dialog).toBeHidden({ timeout: TIMEOUT_MS });

    // The successor has no other organization left to land on.
    await openSettingsFromNavigation(successor.page);
    await expect(successor.page.getByTestId("no-org-create-organization-button")).toBeVisible({
      timeout: TIMEOUT_MS,
    });

    await page.goto("/app/patients");
    // The page renders one filters button per breakpoint; only one is visible.
    await page.getByTestId("patient-filters-button").filter({ visible: true }).click();
    await page.getByTestId("filter-practitioner-checkbox-unassigned").click();
    await page.getByTestId("patient-filters-apply-button").click();
    await expect(patientInTable(page)).toBeVisible({ timeout: TIMEOUT_MS });
  });

  await leaving.context.close();
  await successor.context.close();
});
