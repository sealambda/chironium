import { deleteMedicationRequest } from "@/features/patients/api/medication-requests-api";
import { personQueryKeys } from "@/features/patients/api/person-query-keys";
import {
  RemoveRecordDialog,
  useResolvedOrganizationId,
} from "@/features/patients/ui/detail/remove-record-dialog";
import * as m from "@/paraglide/messages";

interface PrescriptionRemoveDialogProps {
  readonly id: string;
  readonly name: string;
  readonly personId: string;
  readonly organizationId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function PrescriptionRemoveDialog({
  id,
  name,
  personId,
  organizationId,
  open,
  onOpenChange,
}: PrescriptionRemoveDialogProps) {
  const orgId = useResolvedOrganizationId(organizationId);
  return (
    <RemoveRecordDialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.prescription_remove_title({ name })}
      description={m.prescription_remove_desc()}
      confirmLabel={m.common_delete()}
      successMessage={m.prescription_remove_success()}
      invalidateKeys={[personQueryKeys.patientDetailScope(personId)]}
      onConfirm={() => deleteMedicationRequest(id, orgId)}
    />
  );
}
