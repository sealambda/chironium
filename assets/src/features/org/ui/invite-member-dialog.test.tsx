import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InviteMemberDialog } from "@/features/org/ui/invite-member-dialog";
import * as m from "@/paraglide/messages";
import { renderWithQueryClient } from "@/test/render-with-query-client";

const {
  inviteUserToOrganization,
  inviteUserWithPrincipalGrants,
  createPractitioner,
  fetchPractitionersList,
  fetchOrganizationSettings,
  useOrg,
  isEmailEnabled,
} = vi.hoisted(() => ({
  inviteUserToOrganization: vi.fn(),
  inviteUserWithPrincipalGrants: vi.fn(),
  createPractitioner: vi.fn(),
  fetchPractitionersList: vi.fn(),
  fetchOrganizationSettings: vi.fn(),
  useOrg: vi.fn(),
  isEmailEnabled: vi.fn(() => false),
}));

const LINK = {
  url: "https://example.test/app?code=abc",
  code: "abc",
  expiresAt: "2026-10-27T10:00:00Z",
};

vi.mock("@/features/org/api/org-api", () => ({
  inviteUserToOrganization,
  inviteUserWithPrincipalGrants,
  fetchOrganizationSettings,
}));

vi.mock("@/shared/session/use-org", () => ({ useOrg }));

vi.mock("@/features/practitioners/api/practitioners-api", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/practitioners/api/practitioners-api")>();
  return { ...actual, createPractitioner, fetchPractitionersList };
});

vi.mock("@/shared/utils/email-enabled", () => ({ isEmailEnabled }));

function renderDialog() {
  return renderWithQueryClient(
    <InviteMemberDialog
      open
      onOpenChange={vi.fn()}
      organizationId="org_test"
      organizationName="Test Org"
      onInvited={vi.fn().mockResolvedValue(undefined)}
    />,
  );
}

describe("InviteMemberDialog", () => {
  const onOpenChange = vi.fn();
  const onInvited = vi.fn().mockResolvedValue(undefined);
  const organizationId = "org_test";

  const getDialog = () => {
    const dialog = screen.getAllByTestId("invite-member-dialog").at(-1);
    expect(dialog).toBeDefined();
    return dialog as HTMLElement;
  };

  const getLastRoleOption = (value: string) => {
    const option = screen.getAllByTestId(`invite-member-role-option-${value}`).at(-1);
    expect(option).toBeDefined();
    return option as HTMLElement;
  };

  beforeEach(() => {
    fetchPractitionersList.mockResolvedValue([]);
    fetchOrganizationSettings.mockResolvedValue({ invitations: [] });
    useOrg.mockReturnValue({ selectedOrg: { schedulingEnabled: true } });
  });

  afterEach(() => {
    vi.clearAllMocks();
    isEmailEnabled.mockReturnValue(false);
  });

  it("shows the link and code after inviting, without the emailed note when email is off", async () => {
    const user = userEvent.setup();
    inviteUserToOrganization.mockResolvedValue(LINK);

    renderDialog();

    const dialog = getDialog();
    await user.type(within(dialog).getByTestId("invite-member-email-input"), "new@example.com");
    await user.click(within(dialog).getByTestId("invite-member-submit-button"));

    expect(await screen.findByTestId("invitation-link-input")).toHaveValue(LINK.url);
    expect(screen.getByTestId("invitation-code-value")).toHaveValue(LINK.code);
    expect(
      screen.queryByText(m.settings_invite_link_emailed({ email: "new@example.com" })),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(m.settings_invite_link_bound_note({ email: "new@example.com" })),
    ).not.toBeInTheDocument();
  });

  it("shows the emailed note only when email is enabled, and the email-bound note for managers", async () => {
    const user = userEvent.setup();
    isEmailEnabled.mockReturnValue(true);
    inviteUserToOrganization.mockResolvedValue(LINK);

    renderDialog();

    const dialog = getDialog();
    await user.type(within(dialog).getByTestId("invite-member-email-input"), "boss@example.com");
    await user.click(within(dialog).getByTestId("invite-member-role-trigger"));
    await user.click(getLastRoleOption("power_user"));
    await user.click(within(dialog).getByTestId("invite-member-submit-button"));

    expect(
      await screen.findByText(m.settings_invite_link_emailed({ email: "boss@example.com" })),
    ).toBeInTheDocument();
    expect(
      screen.getByText(m.settings_invite_link_bound_note({ email: "boss@example.com" })),
    ).toBeInTheDocument();
  });

  it("invites a new member with the member role", async () => {
    const user = userEvent.setup();
    inviteUserToOrganization.mockResolvedValue(LINK);

    renderWithQueryClient(
      <InviteMemberDialog
        open
        onOpenChange={onOpenChange}
        organizationId={organizationId}
        organizationName="Test Org"
        onInvited={onInvited}
      />,
    );

    const dialog = getDialog();
    await user.type(within(dialog).getByTestId("invite-member-email-input"), "member@example.com");
    await user.click(within(dialog).getByTestId("invite-member-submit-button"));

    await waitFor(() => {
      expect(inviteUserToOrganization).toHaveBeenCalledWith({
        organizationId,
        email: "member@example.com",
        role: "MEMBER",
      });
    });
    expect(inviteUserWithPrincipalGrants).not.toHaveBeenCalled();
    expect(createPractitioner).not.toHaveBeenCalled();
  });

  it("invites a new manager (power user role)", async () => {
    const user = userEvent.setup();
    inviteUserToOrganization.mockResolvedValue(LINK);

    renderWithQueryClient(
      <InviteMemberDialog
        open
        onOpenChange={onOpenChange}
        organizationId={organizationId}
        organizationName="Test Org"
        onInvited={onInvited}
      />,
    );

    const dialog = getDialog();
    await user.type(within(dialog).getByTestId("invite-member-email-input"), "manager@example.com");
    await user.click(within(dialog).getByTestId("invite-member-role-trigger"));
    await user.click(getLastRoleOption("power_user"));
    await user.click(within(dialog).getByTestId("invite-member-submit-button"));

    await waitFor(() => {
      expect(inviteUserToOrganization).toHaveBeenCalledWith({
        organizationId,
        email: "manager@example.com",
        role: "POWER_USER",
      });
    });
  });

  it("creates a practitioner and invites with principal grants when practitioner access is enabled", async () => {
    const user = userEvent.setup();
    createPractitioner.mockResolvedValue({ id: "prac_new" });
    inviteUserWithPrincipalGrants.mockResolvedValue(LINK);

    renderWithQueryClient(
      <InviteMemberDialog
        open
        onOpenChange={onOpenChange}
        organizationId={organizationId}
        organizationName="Test Org"
        onInvited={onInvited}
      />,
    );

    const dialog = getDialog();
    await user.type(
      within(dialog).getByTestId("invite-member-email-input"),
      "clinical@example.com",
    );
    await user.click(within(dialog).getByTestId("invite-member-practitioner-checkbox"));
    const given = within(dialog).getByTestId("invite-member-practitioner-given-name-input");
    const family = within(dialog).getByTestId("invite-member-practitioner-family-name-input");
    await user.type(given, "Jane");
    await user.type(family, "Doe");
    await user.click(within(dialog).getByTestId("invite-member-submit-button"));

    await waitFor(() => {
      expect(createPractitioner).toHaveBeenCalledWith(organizationId, {
        givenName: "Jane",
        familyName: "Doe",
        birthDate: "",
      });
      expect(inviteUserWithPrincipalGrants).toHaveBeenCalledWith({
        organizationId,
        email: "clinical@example.com",
        role: "MEMBER",
        principalGrants: [{ principalType: "PRACTITIONER", principalId: "prac_new" }],
      });
    });
    expect(inviteUserToOrganization).not.toHaveBeenCalled();
    // A practitioner invitation grants patient access, so only the invited address can accept it.
    expect(
      await screen.findByText(m.settings_invite_link_bound_note({ email: "clinical@example.com" })),
    ).toBeInTheDocument();
  });

  it("allows inviting a manager as a practitioner", async () => {
    const user = userEvent.setup();
    createPractitioner.mockResolvedValue({ id: "prac_mgr" });
    inviteUserWithPrincipalGrants.mockResolvedValue(LINK);

    renderWithQueryClient(
      <InviteMemberDialog
        open
        onOpenChange={onOpenChange}
        organizationId={organizationId}
        organizationName="Test Org"
        onInvited={onInvited}
      />,
    );

    const dialog = getDialog();
    await user.type(
      within(dialog).getByTestId("invite-member-email-input"),
      "mgr+prac@example.com",
    );
    await user.click(within(dialog).getByTestId("invite-member-role-trigger"));
    await user.click(getLastRoleOption("power_user"));
    await user.click(within(dialog).getByTestId("invite-member-practitioner-checkbox"));
    const given = within(dialog).getByTestId("invite-member-practitioner-given-name-input");
    const family = within(dialog).getByTestId("invite-member-practitioner-family-name-input");
    await user.type(given, "Pat");
    await user.type(family, "Lee");
    await user.click(within(dialog).getByTestId("invite-member-submit-button"));

    await waitFor(() => {
      expect(inviteUserWithPrincipalGrants).toHaveBeenCalledWith({
        organizationId,
        email: "mgr+prac@example.com",
        role: "POWER_USER",
        principalGrants: [{ principalType: "PRACTITIONER", principalId: "prac_mgr" }],
      });
    });
  });

  it("invites a practitioner who left with their old record", async () => {
    const user = userEvent.setup();
    const name = (given: string) => [{ given: [given], family: "Test", text: `${given} Test` }];
    fetchPractitionersList.mockResolvedValue([
      { id: "prac_here", name: name("Hanna"), active: true },
      { id: "prac_left", name: name("Rosa"), active: false },
    ]);
    inviteUserWithPrincipalGrants.mockResolvedValue(LINK);
    renderDialog();

    const dialog = getDialog();
    await user.type(within(dialog).getByTestId("invite-member-email-input"), "rosa@example.com");
    await user.click(within(dialog).getByTestId("invite-member-practitioner-checkbox"));
    await user.click(await within(dialog).findByTestId("returning-practitioner-trigger"));
    expect(screen.queryByRole("option", { name: /Hanna/ })).not.toBeInTheDocument();
    await user.click(
      await screen.findByRole("option", {
        name: m.settings_invite_practitioner_returning({ name: "Rosa Test" }),
      }),
    );
    expect(
      within(dialog).queryByTestId("invite-member-practitioner-given-name-input"),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByTestId("invite-member-submit-button"));

    await waitFor(() => {
      expect(inviteUserWithPrincipalGrants).toHaveBeenCalledWith({
        organizationId: "org_test",
        email: "rosa@example.com",
        role: "MEMBER",
        principalGrants: [{ principalType: "PRACTITIONER", principalId: "prac_left" }],
      });
    });
    expect(createPractitioner).not.toHaveBeenCalled();
  });

  it("warns about a practitioner someone was already invited as, and mentions booking only with scheduling", async () => {
    const user = userEvent.setup();
    const name = [{ given: ["Rosa"], family: "Test", text: "Rosa Test" }];
    fetchPractitionersList.mockResolvedValue([{ id: "prac_left", name, active: false }]);
    const grant = { principalType: "PRACTITIONER", principalId: "prac_left", active: true };
    fetchOrganizationSettings.mockResolvedValue({
      invitations: [{ state: "PENDING", principalGrants: [grant] }],
    });
    useOrg.mockReturnValue({ selectedOrg: { schedulingEnabled: false } });
    renderDialog();

    const dialog = getDialog();
    await user.click(within(dialog).getByTestId("invite-member-practitioner-checkbox"));
    await user.click(await within(dialog).findByTestId("returning-practitioner-trigger"));
    await user.click(
      await screen.findByRole("option", {
        name: m.settings_invite_practitioner_returning_invited({ name: "Rosa Test" }),
      }),
    );
    expect(dialog).toHaveTextContent(m.settings_invite_practitioner_returning_hint());
    expect(dialog).not.toHaveTextContent(m.settings_practitioner_returning_scheduling_hint());
  });
});
