import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MakeMemberPractitionerDialog } from "@/features/org/ui/make-member-practitioner-dialog";
import * as m from "@/paraglide/messages";
import { renderWithQueryClient } from "@/test/render-with-query-client";

const {
  createPrincipalGrant,
  createPractitioner,
  fetchPractitionersList,
  fetchOrganizationSettings,
} = vi.hoisted(() => ({
  createPrincipalGrant: vi.fn(),
  createPractitioner: vi.fn(),
  fetchPractitionersList: vi.fn(),
  fetchOrganizationSettings: vi.fn(),
}));

vi.mock("@/features/org/api/org-api", () => ({
  createPrincipalGrant,
  fetchOrganizationSettings,
}));

vi.mock("@/shared/session/use-org", () => ({
  useOrg: () => ({ selectedOrg: { schedulingEnabled: true } }),
}));

vi.mock("@/features/practitioners/api/practitioners-api", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/practitioners/api/practitioners-api")>();
  return { ...actual, createPractitioner, fetchPractitionersList };
});

describe("MakeMemberPractitionerDialog", () => {
  const onOpenChange = vi.fn();
  const onSaved = vi.fn().mockResolvedValue(undefined);
  const organizationId = "org_test";

  const getDialog = () => {
    const dialog = screen.getAllByTestId("make-practitioner-dialog").at(-1);
    expect(dialog).toBeDefined();
    return dialog as HTMLElement;
  };

  beforeEach(() => {
    fetchPractitionersList.mockResolvedValue([]);
    fetchOrganizationSettings.mockResolvedValue({ invitations: [] });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("creates a practitioner and links an existing member user", async () => {
    const user = userEvent.setup();
    createPractitioner.mockResolvedValue({ id: "prac_9" });
    createPrincipalGrant.mockResolvedValue(undefined);

    renderWithQueryClient(
      <MakeMemberPractitionerDialog
        open
        onOpenChange={onOpenChange}
        organizationId={organizationId}
        target={{ type: "user", userId: "user_42" }}
        onSaved={onSaved}
      />,
    );

    const dialog = getDialog();
    const given = within(dialog).getByTestId("make-practitioner-given-name-input");
    const family = within(dialog).getByTestId("make-practitioner-family-name-input");
    await user.type(given, "Sam");
    await user.type(family, "River");
    await user.click(within(dialog).getByTestId("make-practitioner-submit-button"));

    await waitFor(() => {
      expect(createPractitioner).toHaveBeenCalledWith(organizationId, {
        givenName: "Sam",
        familyName: "River",
        birthDate: "",
      });
      expect(createPrincipalGrant).toHaveBeenCalledWith({
        organizationId,
        userId: "user_42",
        principalType: "PRACTITIONER",
        principalId: "prac_9",
      });
    });
  });

  it("links a pending invitation to a new practitioner", async () => {
    const user = userEvent.setup();
    createPractitioner.mockResolvedValue({ id: "prac_inv" });
    createPrincipalGrant.mockResolvedValue(undefined);

    renderWithQueryClient(
      <MakeMemberPractitionerDialog
        open
        onOpenChange={onOpenChange}
        organizationId={organizationId}
        target={{ type: "invitation", invitationId: "inv_7" }}
        onSaved={onSaved}
      />,
    );

    const dialog = getDialog();
    const given = within(dialog).getByTestId("make-practitioner-given-name-input");
    const family = within(dialog).getByTestId("make-practitioner-family-name-input");
    await user.type(given, "Alex");
    await user.type(family, "Kim");
    await user.click(within(dialog).getByTestId("make-practitioner-submit-button"));

    await waitFor(() => {
      expect(createPrincipalGrant).toHaveBeenCalledWith({
        organizationId,
        invitationId: "inv_7",
        principalType: "PRACTITIONER",
        principalId: "prac_inv",
      });
    });
  });

  it("links a member to the record of a practitioner who left", async () => {
    const user = userEvent.setup();
    const name = [{ given: ["Rosa"], family: "Test", text: "Rosa Test" }];
    fetchPractitionersList.mockResolvedValue([{ id: "prac_left", name, active: false }]);
    createPrincipalGrant.mockResolvedValue(undefined);

    renderWithQueryClient(
      <MakeMemberPractitionerDialog
        open
        onOpenChange={onOpenChange}
        organizationId={organizationId}
        target={{ type: "user", userId: "user_42" }}
        onSaved={onSaved}
      />,
    );

    const dialog = getDialog();
    await user.click(await within(dialog).findByTestId("returning-practitioner-trigger"));
    await user.click(
      await screen.findByRole("option", {
        name: m.settings_invite_practitioner_returning({ name: "Rosa Test" }),
      }),
    );
    expect(
      within(dialog).queryByTestId("make-practitioner-given-name-input"),
    ).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent(m.settings_practitioner_returning_scheduling_hint());
    await user.click(within(dialog).getByTestId("make-practitioner-submit-button"));

    await waitFor(() => {
      expect(createPrincipalGrant).toHaveBeenCalledWith({
        organizationId,
        userId: "user_42",
        principalType: "PRACTITIONER",
        principalId: "prac_left",
      });
    });
    expect(createPractitioner).not.toHaveBeenCalled();
  });
});
