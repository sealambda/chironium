import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  type ObservationItem,
  updateClinicalNoteObservation,
} from "@/features/customers/api/observations-api";
import { ObservationForm } from "@/features/customers/ui/observation-form";
import { invalidatePersonDetail } from "@/features/customers/utils/person-detail-cache";
import * as m from "@/paraglide/messages";
import { useOrg } from "@/shared/session/use-org";
import { FormDialog } from "@/shared/ui/form-dialog";
import { isoToDateTimeInputParts } from "@/shared/utils/date-time-input";

interface EditObservationDialogProps {
  observation: ObservationItem;
  personId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditObservationDialog({
  observation,
  personId,
  open,
  onOpenChange,
}: Readonly<EditObservationDialogProps>) {
  const [saving, setSaving] = useState(false);
  const [body, setBody] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [effectiveTime, setEffectiveTime] = useState("");
  const { selectedOrg } = useOrg();
  const timeZone = selectedOrg?.timezone;
  const queryClient = useQueryClient();

  // Reset form to the observation's raw markdown each time the dialog opens.
  useEffect(() => {
    if (open) {
      setBody(observation.valueString ?? "");
      const defaults = isoToDateTimeInputParts(observation.effectiveDateTime, timeZone);
      setEffectiveDate(defaults.date);
      setEffectiveTime(defaults.time);
    }
  }, [open, observation, timeZone]);

  const handleSubmit = async () => {
    if (!body.trim()) {
      return;
    }

    setSaving(true);
    try {
      await updateClinicalNoteObservation(
        observation.id,
        { body: body.trim(), effectiveDate, effectiveTime },
        selectedOrg?.id ?? "",
        timeZone,
      );
      await invalidatePersonDetail(queryClient, personId);
      toast.success(m.observations_edit_success());
      onOpenChange(false);
    } catch {
      toast.error(m.onboarding_error());
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog
      title={m.observations_edit_title()}
      open={open}
      onOpenChange={onOpenChange}
      onSubmit={handleSubmit}
      submitDisabled={!body.trim()}
      saving={saving}
    >
      <ObservationForm
        body={body}
        onBodyChange={setBody}
        effectiveDate={effectiveDate}
        onEffectiveDateChange={setEffectiveDate}
        effectiveTime={effectiveTime}
        onEffectiveTimeChange={setEffectiveTime}
        disabled={saving}
        rows={4}
      />
    </FormDialog>
  );
}
