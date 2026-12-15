import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SettingsMemberActionsMenu } from "@/features/org/ui/settings-member-actions-menu";
import type { SettingsMemberTableRow } from "@/features/org/utils/settings-member-table-model";
import * as m from "@/paraglide/messages";

function invitationRow(expired: boolean): SettingsMemberTableRow {
  return {
    key: "inv-1",
    primary: "invitee@example.com",
    secondary: null,
    roleDisplay: "Member",
    status: "Pending invite",
    source: { kind: "invitation", invitationId: "inv-1", expired },
    orgRole: "MEMBER",
    isOwner: false,
    hasPractitionerGrant: false,
    practitionerNamePreset: { givenName: "", familyName: "" },
  };
}

function membershipRow(userId: string): SettingsMemberTableRow {
  return {
    key: userId,
    primary: "Member Name",
    secondary: "member@example.com",
    roleDisplay: "Member",
    status: "Active",
    source: { kind: "membership", organizationUserId: "ou-1", userId },
    orgRole: "MEMBER",
    isOwner: false,
    hasPractitionerGrant: true,
    practitionerNamePreset: { givenName: "", familyName: "" },
  };
}

async function openMenuFor(row: SettingsMemberTableRow) {
  const user = userEvent.setup();
  const handlers = {
    onCopyInvitationLink: vi.fn(),
    onRenewInvitation: vi.fn(),
    onRemoveMember: vi.fn(),
  };

  render(
    <SettingsMemberActionsMenu
      row={row}
      currentUserId="current-user"
      onEditRole={vi.fn()}
      onMakePractitioner={vi.fn()}
      onRevokeInvitation={vi.fn()}
      {...handlers}
    />,
  );
  await user.click(screen.getByTestId(`member-actions-${row.key}`));
  return { user, row, ...handlers };
}

const openMenu = (expired: boolean) => openMenuFor(invitationRow(expired));

describe("SettingsMemberActionsMenu", () => {
  afterEach(cleanup);

  it("offers Copy link on an unexpired invitation", async () => {
    const { user, row, onCopyInvitationLink } = await openMenu(false);

    expect(screen.queryByText(m.settings_member_renew_invitation())).not.toBeInTheDocument();
    expect(screen.getByText(m.settings_member_revoke_invitation())).toBeInTheDocument();

    await user.click(screen.getByText(m.settings_member_copy_link()));
    expect(onCopyInvitationLink).toHaveBeenCalledWith(row);
  });

  it("offers Renew instead on an expired invitation", async () => {
    const { user, row, onRenewInvitation } = await openMenu(true);

    expect(screen.queryByText(m.settings_member_copy_link())).not.toBeInTheDocument();
    expect(screen.getByText(m.settings_member_revoke_invitation())).toBeInTheDocument();

    await user.click(screen.getByText(m.settings_member_renew_invitation()));
    expect(onRenewInvitation).toHaveBeenCalledWith(row);
  });

  it("offers to remove another member", async () => {
    const { user, row, onRemoveMember } = await openMenuFor(membershipRow("other-user"));

    await user.click(screen.getByText(m.settings_member_remove()));
    expect(onRemoveMember).toHaveBeenCalledWith(row);
  });

  it("does not offer to remove the signed-in user", async () => {
    await openMenuFor(membershipRow("current-user"));

    expect(screen.getByText(m.settings_member_edit_role())).toBeInTheDocument();
    expect(screen.queryByText(m.settings_member_remove())).not.toBeInTheDocument();
  });

  it("does not offer to remove a pending invitation", async () => {
    await openMenu(false);

    expect(screen.queryByText(m.settings_member_remove())).not.toBeInTheDocument();
  });
});
