import { useQueryClient } from "@tanstack/react-query";
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { createClinicalNoteObservations } from "@/features/customers/api/observations-api";
import { ObservationForm } from "@/features/customers/ui/observation-form";
import { invalidatePersonDetail } from "@/features/customers/utils/person-detail-cache";
import * as m from "@/paraglide/messages";
import { useControllableState } from "@/shared/hooks/use-controllable-state";
import { useOrg } from "@/shared/session/use-org";
import { FormDialog } from "@/shared/ui/form-dialog";
import { toDateTimeInputParts } from "@/shared/utils/date-time-input";

interface AddObservationDialogProps {
  personId: string;
  patientId: string | null;
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function defaultObservationValues(timeZone: string | undefined) {
  const current = toDateTimeInputParts(new Date(), timeZone);

  return {
    body: "",
    effectiveDate: current.date,
    effectiveTime: current.time,
  };
}

export function AddObservationDialog({
  personId,
  patientId,
  children,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: Readonly<AddObservationDialogProps>) {
  const [open, setOpen] = useControllableState({
    value: controlledOpen,
    defaultValue: false,
    onChange: controlledOnOpenChange,
  });
  const [saving, setSaving] = useState(false);
  const [body, setBody] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [effectiveTime, setEffectiveTime] = useState("");
  const didResetOnOpen = useRef(false);
  const { selectedOrg } = useOrg();
  const timeZone = selectedOrg?.timezone;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!open) {
      didResetOnOpen.current = false;
      return;
    }

    if (didResetOnOpen.current) {
      return;
    }

    didResetOnOpen.current = true;
    const defaults = defaultObservationValues(timeZone);
    setBody(defaults.body);
    setEffectiveDate(defaults.effectiveDate);
    setEffectiveTime(defaults.effectiveTime);
  }, [open, timeZone]);

  const handleSubmit = async () => {
    if (!body.trim() || !patientId) {
      if (!patientId) {
        toast.error(m.onboarding_error());
      }
      return;
    }

    setSaving(true);
    try {
      await createClinicalNoteObservations(
        [{ body: body.trim(), effectiveDate, effectiveTime }],
        patientId,
        selectedOrg?.id ?? "",
        timeZone,
      );
      await invalidatePersonDetail(queryClient, personId);
      toast.success(m.observations_add_success());
      setOpen(false);
      const defaults = defaultObservationValues(timeZone);
      setBody(defaults.body);
      setEffectiveDate(defaults.effectiveDate);
      setEffectiveTime(defaults.effectiveTime);
    } catch {
      toast.error(m.onboarding_error());
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog
      title={m.common_add()}
      open={open}
      onOpenChange={setOpen}
      onSubmit={handleSubmit}
      submitDisabled={!body.trim()}
      saving={saving}
      trigger={children === undefined ? undefined : (children as ReactElement)}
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
