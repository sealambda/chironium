import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  RemoveMemberDialog,
  type RemoveMemberTarget,
} from "@/features/org/ui/remove-member-dialog";
import * as m from "@/paraglide/messages";
import { renderWithQueryClient } from "@/test/render-with-query-client";

const { removeOrganizationMember, countAssignedPatients, fetchPractitionersList } = vi.hoisted(
  () => ({
    removeOrganizationMember: vi.fn(),
    countAssignedPatients: vi.fn(),
    fetchPractitionersList: vi.fn(),
  }),
);

vi.mock("@/features/org/api/org-api", () => ({ removeOrganizationMember }));

vi.mock("@/features/practitioners/api/practitioners-api", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/practitioners/api/practitioners-api")>();
  return { ...actual, countAssignedPatients, fetchPractitionersList };
});

const organizationId = "org_test";

const practitionerTarget: RemoveMemberTarget = {
  organizationUserId: "ou_ana",
  name: "Ana Leaving",
  practitionerIds: ["prac_ana"],
};

function practitioner(id: string, given: string, active = true) {
  return { id, name: [{ given: [given], family: "Test", text: `${given} Test` }], active };
}

describe("RemoveMemberDialog", () => {
  const onOpenChange = vi.fn();
  const onRemoved = vi.fn().mockResolvedValue(undefined);

  const renderDialog = (target: RemoveMemberTarget) =>
    renderWithQueryClient(
      <RemoveMemberDialog
        open
        onOpenChange={onOpenChange}
        organizationId={organizationId}
        target={target}
        onRemoved={onRemoved}
      />,
    );

  const confirmButton = () => screen.getByTestId("remove-member-confirm-button");

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("removes a member without patients straight away", async () => {
    const user = userEvent.setup();
    removeOrganizationMember.mockResolvedValue(undefined);

    renderDialog({ organizationUserId: "ou_plain", name: "Plain Member", practitionerIds: [] });

    expect(screen.queryByTestId("remove-member-patients-trigger")).not.toBeInTheDocument();
    await user.click(confirmButton());

    await waitFor(() => {
      expect(removeOrganizationMember).toHaveBeenCalledWith({
        organizationId,
        organizationUserId: "ou_plain",
        reassignToPractitionerId: null,
      });
    });
    expect(countAssignedPatients).not.toHaveBeenCalled();
    expect(onRemoved).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("skips the patients question for a practitioner with no patients", async () => {
    countAssignedPatients.mockResolvedValue(0);

    renderDialog(practitionerTarget);

    await waitFor(() => expect(confirmButton()).toBeEnabled());
    expect(screen.queryByTestId("remove-member-patients-trigger")).not.toBeInTheDocument();
  });

  it("asks what happens to the patients before it allows removal", async () => {
    const user = userEvent.setup();
    countAssignedPatients.mockResolvedValue(12);
    fetchPractitionersList.mockResolvedValue([]);
    removeOrganizationMember.mockResolvedValue(undefined);

    renderDialog(practitionerTarget);

    const dialog = await screen.findByTestId("remove-member-dialog");
    await within(dialog).findByText(m.settings_remove_member_patients_label({ count: 12 }));
    expect(countAssignedPatients).toHaveBeenCalledWith(organizationId, ["prac_ana"]);
    expect(confirmButton()).toBeDisabled();

    await user.click(within(dialog).getByTestId("remove-member-patients-trigger"));
    await user.click(screen.getByTestId("remove-member-patients-option-unassigned"));
    await user.click(confirmButton());

    await waitFor(() => {
      expect(removeOrganizationMember).toHaveBeenCalledWith({
        organizationId,
        organizationUserId: "ou_ana",
        reassignToPractitionerId: null,
      });
    });
  });

  it("counts the patients of every practitioner the member acts as in one request", async () => {
    countAssignedPatients.mockResolvedValue(5);
    fetchPractitionersList.mockResolvedValue([]);

    renderDialog({ ...practitionerTarget, practitionerIds: ["prac_ana", "prac_ana_2"] });

    await screen.findByText(m.settings_remove_member_patients_label({ count: 5 }));
    expect(countAssignedPatients).toHaveBeenCalledExactlyOnceWith(organizationId, [
      "prac_ana",
      "prac_ana_2",
    ]);
  });

  it("reassigns the patients to the chosen practitioner", async () => {
    const user = userEvent.setup();
    countAssignedPatients.mockResolvedValue(3);
    fetchPractitionersList.mockResolvedValue([
      practitioner("prac_ana", "Ana"),
      practitioner("prac_marta", "Marta"),
      practitioner("prac_retired", "Retired", false),
    ]);
    removeOrganizationMember.mockResolvedValue(undefined);

    renderDialog(practitionerTarget);

    await user.click(await screen.findByTestId("remove-member-patients-trigger"));
    // Neither the member being removed nor an inactive practitioner can take over.
    expect(screen.queryByTestId("remove-member-patients-option-prac_ana")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("remove-member-patients-option-prac_retired"),
    ).not.toBeInTheDocument();
    await user.click(await screen.findByTestId("remove-member-patients-option-prac_marta"));
    await user.click(confirmButton());

    await waitFor(() => {
      expect(removeOrganizationMember).toHaveBeenCalledWith({
        organizationId,
        organizationUserId: "ou_ana",
        reassignToPractitionerId: "prac_marta",
      });
    });
  });

  it("shows the server's error and keeps the dialog open", async () => {
    const user = userEvent.setup();
    removeOrganizationMember.mockRejectedValue(new Error("must be an active practitioner"));

    renderDialog({ organizationUserId: "ou_plain", name: "Plain Member", practitionerIds: [] });
    await user.click(confirmButton());

    expect(await screen.findByText("must be an active practitioner")).toBeInTheDocument();
    expect(onRemoved).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
