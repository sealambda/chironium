import { useQuery } from "@tanstack/react-query";

import {
  fetchPractitionersList,
  sortPractitionersByGivenNameAsc,
} from "@/features/practitioners/api/practitioners-api";
import * as m from "@/paraglide/messages";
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
}

/** Offers practitioners who left, so that they keep their record. Hidden when nobody did. */
export function ReturningPractitionerField({
  organizationId,
  value,
  onChange,
}: Readonly<ReturningPractitionerFieldProps>) {
  const { data: practitioners = [] } = useQuery({
    queryKey: practitionersBulkReassignQueryKey(organizationId),
    queryFn: () => fetchPractitionersList(organizationId),
  });
  const former = practitioners.filter(({ active }) => active === false);
  if (former.length === 0) {
    return null;
  }

  const choices = [
    { value: NEW_PRACTITIONER, label: m.settings_invite_practitioner_new() },
    ...sortPractitionersByGivenNameAsc(former).map(({ id, name }) => ({
      value: id,
      label: m.settings_invite_practitioner_returning({ name: formatPersonName(name) }),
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
        <SelectTrigger className="w-full" data-testid="invite-member-returning-trigger">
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
        <FieldDescription>{m.settings_invite_practitioner_returning_hint()}</FieldDescription>
      ) : null}
    </Field>
  );
}
