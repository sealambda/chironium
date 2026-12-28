import { useQuery } from "@tanstack/react-query";

import { fetchOrganizationSettings } from "@/features/org/api/org-api";
import { orgSettingsQueryKey } from "@/features/org/api/org-settings-query-key";
import { invitedPractitionerIds } from "@/features/org/utils/settings-member-table-model";
import {
  fetchPractitionersList,
  sortPractitionersByGivenNameAsc,
} from "@/features/practitioners/api/practitioners-api";
import * as m from "@/paraglide/messages";
import { hasModule } from "@/shared/session/org-modules";
import { useOrg } from "@/shared/session/use-org";
import { Field, FieldDescription, FieldLabel } from "@/shared/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectPositioner,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/select";
import { formatPersonName } from "@/shared/utils/person-utils";
import { practitionersBulkReassignQueryKey } from "@/shared/utils/query-keys";

const NEW_PRACTITIONER = "new";

interface ReturningPractitionerFieldProps {
  organizationId: string;
  /** The former practitioner to bring back, or `null` for a new one. */
  value: string | null;
  onChange: (practitionerId: string | null) => void;
  /** Whether they come back only after accepting an invitation. */
  isInvitation: boolean;
}

/** Offers practitioners who left, so that they keep their record. Hidden when nobody did. */
export function ReturningPractitionerField({
  organizationId,
  value,
  onChange,
  isInvitation,
}: Readonly<ReturningPractitionerFieldProps>) {
  const { data: practitioners = [] } = useQuery({
    queryKey: practitionersBulkReassignQueryKey(organizationId),
    queryFn: () => fetchPractitionersList(organizationId),
  });
  const { data: organization } = useQuery({
    queryKey: orgSettingsQueryKey(organizationId),
    queryFn: () => fetchOrganizationSettings(organizationId),
  });
  const { selectedOrg } = useOrg();
  const former = practitioners.filter(({ active }) => active === false);
  if (former.length === 0) {
    return null;
  }

  const invited = invitedPractitionerIds(organization);
  const returningLabel = (id: string, name: string) =>
    // Two people who accept would share one record.
    invited.has(id)
      ? m.settings_invite_practitioner_returning_invited({ name })
      : m.settings_invite_practitioner_returning({ name });
  const choices = [
    { value: NEW_PRACTITIONER, label: m.settings_invite_practitioner_new() },
    ...sortPractitionersByGivenNameAsc(former).map(({ id, name }) => ({
      value: id,
      label: returningLabel(id, formatPersonName(name)),
    })),
  ];
  return (
    <Field>
      <FieldLabel>{m.settings_role_practitioner()}</FieldLabel>
      <Select
        value={value ?? NEW_PRACTITIONER}
        onValueChange={(next) => onChange(next === NEW_PRACTITIONER ? null : next)}
        items={choices}
      >
        <SelectTrigger className="w-full" data-testid="returning-practitioner-trigger">
          <SelectValue />
        </SelectTrigger>
        <SelectPositioner>
          <SelectContent>
            {choices.map((choice) => (
              <SelectItem key={choice.value} value={choice.value}>
                {choice.label}
              </SelectItem>
            ))}
          </SelectContent>
        </SelectPositioner>
      </Select>
      {value ? (
        <FieldDescription>
          {isInvitation
            ? m.settings_invite_practitioner_returning_hint()
            : m.settings_make_practitioner_returning_hint()}
          {hasModule(selectedOrg, "scheduling")
            ? ` ${m.settings_practitioner_returning_scheduling_hint()}`
            : null}
        </FieldDescription>
      ) : null}
    </Field>
  );
}
