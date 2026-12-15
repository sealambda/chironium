import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { removeOrganizationMember } from "@/features/org/api/org-api";
import { countPersons } from "@/features/patients/api/persons-api";
import {
  fetchPractitionersList,
  sortPractitionersByGivenNameAsc,
} from "@/features/practitioners/api/practitioners-api";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectPositioner,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/select";
import { formatPersonName } from "@/shared/utils/person-utils";
import { patientsQueryKeys, practitionersBulkReassignQueryKey } from "@/shared/utils/query-keys";

/** Select value that leaves the member's patients without a practitioner. */
const LEAVE_UNASSIGNED = "unassigned";

export interface RemoveMemberTarget {
  organizationUserId: string;
  name: string;
  /** Practitioners the member acts as, whose patients need a decision. */
  practitionerIds: string[];
}

interface RemoveMemberDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly organizationId: string;
  readonly target: RemoveMemberTarget | null;
  readonly onRemoved: () => Promise<void>;
}

// shortcut: a patient assigned to two of the member's practitioners counts twice; count on
// the server once the UI lets one member act as several practitioners.
async function countAssignedPatients(
  organizationId: string,
  practitionerIds: readonly string[],
): Promise<number> {
  const counts = await Promise.all(
    practitionerIds.map((practitionerId) => countPersons(organizationId, practitionerId)),
  );
  return counts.reduce((total, count) => total + count, 0);
}

export function RemoveMemberDialog({
  open,
  onOpenChange,
  organizationId,
  target,
  onRemoved,
}: Readonly<RemoveMemberDialogProps>) {
  // `null` until the manager decides what happens to the member's patients.
  const [patientsChoice, setPatientsChoice] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const practitionerIds = target?.practitionerIds ?? [];
  const isPractitioner = practitionerIds.length > 0;

  const { data: assignedPatients, error: countError } = useQuery({
    queryKey: patientsQueryKeys.personsAssignedCount(organizationId, practitionerIds),
    queryFn: () => countAssignedPatients(organizationId, practitionerIds),
    enabled: open && isPractitioner,
  });
  const patientCount = isPractitioner ? assignedPatients : 0;
  const hasPatients = patientCount !== undefined && patientCount > 0;

  const { data: practitioners = [] } = useQuery({
    queryKey: practitionersBulkReassignQueryKey(organizationId),
    queryFn: () => fetchPractitionersList(organizationId),
    enabled: open && hasPatients,
  });

  const choices = useMemo(() => {
    const successors = practitioners.filter(
      (practitioner) =>
        practitioner.active !== false && !target?.practitionerIds.includes(practitioner.id),
    );
    return [
      { value: LEAVE_UNASSIGNED, label: m.settings_remove_member_patients_unassigned() },
      ...sortPractitionersByGivenNameAsc(successors).map((practitioner) => ({
        value: practitioner.id,
        label: m.settings_remove_member_patients_reassign_to({
          name: formatPersonName(practitioner.name),
        }),
      })),
    ];
  }, [practitioners, target]);

  useEffect(() => {
    if (open && target) {
      setPatientsChoice(null);
      setError(null);
    }
  }, [target, open]);

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setError(null);
      setRemoving(false);
    }
  };

  const handleRemove = async () => {
    if (!target) {
      return;
    }
    setError(null);
    setRemoving(true);
    try {
      await removeOrganizationMember({
        organizationId,
        organizationUserId: target.organizationUserId,
        reassignToPractitionerId:
          patientsChoice === null || patientsChoice === LEAVE_UNASSIGNED ? null : patientsChoice,
      });
      toast.success(m.settings_remove_member_success());
      handleOpenChange(false);
      await onRemoved();
    } catch (err) {
      setError(err instanceof Error ? err.message : m.settings_member_action_error());
    } finally {
      setRemoving(false);
    }
  };

  const shownError = error ?? (countError ? m.settings_member_action_error() : null);
  const canRemove =
    target !== null && patientCount !== undefined && (!hasPatients || patientsChoice !== null);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent data-testid="remove-member-dialog">
        <DialogHeader>
          <DialogTitle>{m.settings_remove_member_dialog_title()}</DialogTitle>
          <DialogDescription>
            {m.settings_remove_member_dialog_desc({ name: target?.name ?? "" })}
          </DialogDescription>
        </DialogHeader>

        {hasPatients ? (
          <FieldGroup>
            <Field>
              <FieldLabel>
                {m.settings_remove_member_patients_label({ count: patientCount })}
              </FieldLabel>
              <Select value={patientsChoice} onValueChange={setPatientsChoice} items={choices}>
                <SelectTrigger className="w-full" data-testid="remove-member-patients-trigger">
                  <SelectValue placeholder={m.settings_remove_member_patients_placeholder()} />
                </SelectTrigger>
                <SelectPositioner>
                  <SelectContent>
                    {choices.map((choice) => (
                      <SelectItem
                        key={choice.value}
                        value={choice.value}
                        data-testid={`remove-member-patients-option-${choice.value}`}
                      >
                        {choice.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </SelectPositioner>
              </Select>
              <FieldDescription>{m.settings_remove_member_patients_hint()}</FieldDescription>
            </Field>
          </FieldGroup>
        ) : null}

        {shownError ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {shownError}
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
            {m.common_cancel()}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void handleRemove()}
            loading={removing}
            disabled={!canRemove}
            data-testid="remove-member-confirm-button"
          >
            {removing ? m.settings_remove_member_removing() : m.settings_remove_member_submit()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
