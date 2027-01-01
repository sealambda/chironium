import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { AlertCircle, Building2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  fetchOrganizationSettings,
  renewInvitation,
  revokeInvitation,
  updateOrganizationSettings,
} from "@/features/org/api/org-api";
import { orgSettingsQueryKey } from "@/features/org/api/org-settings-query-key";
import {
  EditMemberRoleDialog,
  type EditMemberRoleTarget,
} from "@/features/org/ui/edit-member-role-dialog";
import {
  InvitationLinkDialog,
  type InvitationLinkTarget,
} from "@/features/org/ui/invitation-link-dialog";
import { InviteMemberDialog } from "@/features/org/ui/invite-member-dialog";
import {
  MakeMemberPractitionerDialog,
  type MakePractitionerTarget,
} from "@/features/org/ui/make-member-practitioner-dialog";
import { OrganizationCard } from "@/features/org/ui/organization-card";
import {
  RemoveMemberDialog,
  type RemoveMemberTarget,
} from "@/features/org/ui/remove-member-dialog";
import { SettingsMemberActionsMenu } from "@/features/org/ui/settings-member-actions-menu";
import { SettingsMemberRoleStatusFields } from "@/features/org/ui/settings-member-role-status-fields";
import {
  activePractitionerIds,
  buildSettingsMemberRows,
  canManageOrgMembers,
  memberRowHasActions,
  type SettingsMemberTableRow,
} from "@/features/org/utils/settings-member-table-model";
import { SchedulingSettings } from "@/features/scheduling/ui/settings/scheduling-settings";
import * as m from "@/paraglide/messages";
import { queryClient } from "@/shared/api/query-client";
import { hasModule } from "@/shared/session/org-modules";
import { useCurrentUser } from "@/shared/session/use-current-user";
import { useOrg } from "@/shared/session/use-org";
import { EmptyState } from "@/shared/ui/empty-state";
import { Loading } from "@/shared/ui/loading";
import { PageHeader } from "@/shared/ui/page-header";
import { SettingsCard } from "@/shared/ui/settings-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import {
  patientsQueryKeys,
  practitionersBulkReassignQueryKey,
  schedulingQueryKey,
} from "@/shared/utils/query-keys";
import { cn } from "@/shared/utils/utils";

import { SubscriptionsPage } from "./subscriptions-page";

function settingsTab(tab: string | undefined, showScheduling: boolean) {
  return tab === "scheduling" && !showScheduling ? "general" : (tab ?? "general");
}

function SettingsNavigation({
  showScheduling,
  active,
}: Readonly<{ showScheduling: boolean; active: string }>) {
  const tabs = [
    { tab: undefined, label: m.settings_general() },
    { tab: "members", label: m.settings_members_section_title() },
    { tab: "scheduling", label: m.scheduling_settings_title() },
    { tab: "plans", label: m.subscriptions_title() },
  ] as const;
  return (
    <nav
      aria-label={m.settings_title()}
      className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 sm:w-fit"
    >
      {tabs
        .filter(({ tab }) => showScheduling || tab !== "scheduling")
        .map(({ tab, label }) => {
          const current = (tab ?? "general") === active;
          return (
            <Link
              key={label}
              to="/settings"
              search={{ tab }}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex min-h-9 grow basis-2/5 items-center justify-center rounded-md px-3 py-1.5 text-center text-sm font-medium sm:basis-auto",
                current
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </Link>
          );
        })}
    </nav>
  );
}

interface MembersProps {
  memberRows: SettingsMemberTableRow[];
  canManageMembers: boolean;
  memberActionsMenu: (row: SettingsMemberTableRow) => React.ReactNode;
  onInvite: () => void;
}

function MembersSection({
  memberRows,
  canManageMembers,
  memberActionsMenu,
  onInvite,
}: Readonly<MembersProps>) {
  const hasVisibleMembers = memberRows.length > 0;
  return (
    <SettingsCard
      title={m.settings_members_section_title()}
      action={
        hasVisibleMembers && canManageMembers
          ? {
              label: m.settings_invite_member(),
              onClick: onInvite,
              testId: "settings-invite-member-button",
            }
          : undefined
      }
    >
      {hasVisibleMembers ? (
        <>
          <div className="space-y-3 lg:hidden">
            {memberRows.map((row: SettingsMemberTableRow) => {
              const showActionSlot = canManageMembers && memberRowHasActions(row);
              return (
                <div
                  key={row.key}
                  className="relative rounded-lg border border-border/60 bg-card px-4 py-3 shadow-sm"
                >
                  {showActionSlot ? (
                    <div className="absolute end-3 top-3">{memberActionsMenu(row)}</div>
                  ) : null}
                  <div
                    className={cn(
                      "flex min-w-0 flex-col gap-1",
                      showActionSlot ? "pe-10" : undefined,
                    )}
                  >
                    <span className="font-medium wrap-anywhere">{row.primary}</span>
                    {row.secondary ? (
                      <span className="text-sm wrap-anywhere text-muted-foreground">
                        {row.secondary}
                      </span>
                    ) : null}
                    <SettingsMemberRoleStatusFields row={row} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{m.settings_members_user_col()}</TableHead>
                  <TableHead>{m.settings_members_role_col()}</TableHead>
                  <TableHead>{m.settings_members_status_col()}</TableHead>
                  {canManageMembers ? (
                    <TableHead className="w-14 text-end">
                      <span className="sr-only">{m.settings_members_actions_aria()}</span>
                    </TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {memberRows.map((row: SettingsMemberTableRow) => (
                  <TableRow key={row.key}>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium">{row.primary}</span>
                        {row.secondary ? (
                          <span className="text-sm text-muted-foreground">{row.secondary}</span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>{row.roleDisplay}</TableCell>
                    <TableCell>{row.status}</TableCell>
                    {canManageMembers ? (
                      <TableCell className="text-end">{memberActionsMenu(row)}</TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <div className="space-y-2 text-sm">
          <p className="font-medium text-foreground">{m.settings_members_not_visible_title()}</p>
          <p className="text-muted-foreground">{m.settings_members_not_visible_desc()}</p>
        </div>
      )}
    </SettingsCard>
  );
}

export function SettingsPage() {
  const { tab } = useSearch({ from: "/_app/settings" });
  const { user: currentUser } = useCurrentUser();
  const { selectedOrg, loading: orgLoading, refreshOrgs } = useOrg();
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [editRoleTarget, setEditRoleTarget] = useState<EditMemberRoleTarget | null>(null);
  const [makePractitionerTarget, setMakePractitionerTarget] =
    useState<MakePractitionerTarget | null>(null);
  const [removeTarget, setRemoveTarget] = useState<RemoveMemberTarget | null>(null);
  const [linkTarget, setLinkTarget] = useState<InvitationLinkTarget | null>(null);
  const [isLinkOpen, setIsLinkOpen] = useState(false);

  const {
    data: organization,
    isLoading: settingsLoading,
    error: settingsError,
  } = useQuery({
    queryKey: orgSettingsQueryKey(selectedOrg?.id ?? ""),
    queryFn: () => fetchOrganizationSettings(selectedOrg?.id ?? ""),
    enabled: Boolean(selectedOrg?.id),
  });

  const memberRows = useMemo((): SettingsMemberTableRow[] => {
    if (!organization) {
      return [];
    }
    return buildSettingsMemberRows(organization);
  }, [organization]);

  const canManageMembers = useMemo(
    () => canManageOrgMembers(organization, currentUser?.id),
    [organization, currentUser?.id],
  );

  const showScheduling = canManageMembers && hasModule(selectedOrg, "scheduling");
  const active = settingsTab(tab, showScheduling);

  const invalidateSettings = () =>
    queryClient.invalidateQueries({
      queryKey: orgSettingsQueryKey(selectedOrg?.id ?? ""),
    });

  const invalidateAfterPractitionerLinked = async () => {
    await invalidateSettings();
    if (selectedOrg?.id) {
      await queryClient.invalidateQueries({
        queryKey: practitionersBulkReassignQueryKey(selectedOrg.id),
      });
      // Every practitioner has a schedule.
      await queryClient.invalidateQueries({ queryKey: schedulingQueryKey(selectedOrg.id) });
    }
  };

  // Removal retires the member's practitioner and moves their patients.
  const invalidateAfterMemberRemoved = async () => {
    await invalidateAfterPractitionerLinked();
    if (selectedOrg?.id) {
      await queryClient.invalidateQueries({
        queryKey: patientsQueryKeys.personsPrefix(selectedOrg.id),
      });
    }
  };

  const handleRemoveMember = (row: SettingsMemberTableRow) => {
    const { source } = row;
    if (source.kind !== "membership") {
      return;
    }
    const membership = organization?.organizationUsers.find(
      (organizationUser) => organizationUser.id === source.organizationUserId,
    );
    setRemoveTarget({
      organizationUserId: source.organizationUserId,
      name: row.primary,
      practitionerIds: activePractitionerIds(membership?.principalGrants),
    });
  };

  const handleRevokeInvitation = async (invitationId: string) => {
    if (!selectedOrg?.id) {
      return;
    }

    try {
      await revokeInvitation({
        organizationId: selectedOrg.id,
        invitationId,
      });

      toast.success(m.settings_revoke_invitation_success());
      await invalidateSettings();
    } catch (error) {
      const message = error instanceof Error ? error.message : m.settings_revoke_invitation_error();
      toast.error(message);
    }
  };

  const openInvitationLink = (target: InvitationLinkTarget) => {
    setLinkTarget(target);
    setIsLinkOpen(true);
  };

  const invitationLinkTarget = (row: SettingsMemberTableRow): InvitationLinkTarget | null =>
    row.source.kind === "invitation"
      ? {
          invitationId: row.source.invitationId,
          email: row.primary,
          boundToEmail: row.orgRole === "POWER_USER" || row.hasPractitionerGrant,
        }
      : null;

  const handleCopyInvitationLink = (row: SettingsMemberTableRow) => {
    const target = invitationLinkTarget(row);
    if (target) {
      openInvitationLink(target);
    }
  };

  const handleRenewInvitation = async (row: SettingsMemberTableRow) => {
    const target = invitationLinkTarget(row);
    if (!selectedOrg?.id || !target) {
      return;
    }

    try {
      const link = await renewInvitation({
        organizationId: selectedOrg.id,
        invitationId: target.invitationId,
      });
      openInvitationLink({ ...target, link });
      await invalidateSettings();
    } catch {
      toast.error(m.settings_renew_invitation_error());
    }
  };

  const memberActionsMenu = (row: SettingsMemberTableRow) => (
    <SettingsMemberActionsMenu
      row={row}
      currentUserId={currentUser?.id}
      onEditRole={setEditRoleTarget}
      onMakePractitioner={setMakePractitionerTarget}
      onRevokeInvitation={(invitationId) => {
        void handleRevokeInvitation(invitationId);
      }}
      onCopyInvitationLink={handleCopyInvitationLink}
      onRenewInvitation={(target) => {
        void handleRenewInvitation(target);
      }}
      onRemoveMember={handleRemoveMember}
    />
  );

  if (orgLoading || settingsLoading) {
    return <Loading />;
  }

  if (!selectedOrg) {
    return <EmptyState icon={Building2} title={m.no_org()} description={m.no_org_desc()} />;
  }

  if (settingsError) {
    const message = settingsError instanceof Error ? settingsError.message : String(settingsError);
    return <EmptyState icon={AlertCircle} title={m.settings_error()} description={message} />;
  }

  return (
    <div className="space-y-4">
      <PageHeader title={m.settings_title()} testId="settings-heading" />
      <SettingsNavigation showScheduling={showScheduling} active={active} />
      {active === "plans" ? (
        <SubscriptionsPage
          key={selectedOrg.id}
          organizationId={selectedOrg.id}
          canAddPlans={canManageMembers}
        />
      ) : null}
      {active === "general" ? (
        <OrganizationCard
          organization={organization}
          selectedOrg={selectedOrg}
          canEdit={canManageMembers}
          onSettingsChanged={async () => {
            await invalidateSettings();
            await refreshOrgs();
          }}
        />
      ) : null}

      {active === "members" ? (
        <MembersSection
          memberRows={memberRows}
          canManageMembers={canManageMembers}
          memberActionsMenu={memberActionsMenu}
          onInvite={() => setIsInviteOpen(true)}
        />
      ) : null}

      {active === "scheduling" ? (
        <SchedulingSettings
          saveContact={updateOrganizationSettings}
          organization={selectedOrg}
          locale={organization?.preferredLocale}
        />
      ) : null}

      <InviteMemberDialog
        open={isInviteOpen}
        onOpenChange={setIsInviteOpen}
        organizationId={selectedOrg.id}
        organizationName={organization?.name ?? selectedOrg.name}
        onInvited={invalidateAfterPractitionerLinked}
      />
      <InvitationLinkDialog
        organizationId={selectedOrg.id}
        organizationName={organization?.name ?? selectedOrg.name}
        target={linkTarget}
        open={isLinkOpen}
        onOpenChange={setIsLinkOpen}
        onClosed={() => setLinkTarget(null)}
      />
      <EditMemberRoleDialog
        open={editRoleTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditRoleTarget(null);
          }
        }}
        organizationId={selectedOrg.id}
        target={editRoleTarget}
        onSaved={invalidateSettings}
      />
      <MakeMemberPractitionerDialog
        open={makePractitionerTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setMakePractitionerTarget(null);
          }
        }}
        organizationId={selectedOrg.id}
        target={makePractitionerTarget}
        onSaved={invalidateAfterPractitionerLinked}
      />
      <RemoveMemberDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRemoveTarget(null);
          }
        }}
        organizationId={selectedOrg.id}
        target={removeTarget}
        onRemoved={invalidateAfterMemberRemoved}
      />
    </div>
  );
}
