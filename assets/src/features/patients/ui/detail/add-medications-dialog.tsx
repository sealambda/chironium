import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import {
  createMedicationsFromTags,
  type MedicationCreateOptions,
} from "@/features/patients/api/medications-api";
import { useTerminologyTagList } from "@/features/patients/hooks/use-terminology-tag-list";
import { TerminologyTagInput } from "@/features/patients/ui/terminology-tag-input";
import { invalidatePersonDetail } from "@/features/patients/utils/person-detail-cache";
import * as m from "@/paraglide/messages";
import { useControllableState } from "@/shared/hooks/use-controllable-state";
import { useOrg } from "@/shared/session/use-org";
import { DatePickerString } from "@/shared/ui/date-picker";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { FormDialog } from "@/shared/ui/form-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectPositioner,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/select";
import { toDateTimeEnd, toDateTimeStart, todayDateInput } from "@/shared/utils/date-time-input";

type MedicationCourseState = "current" | "past";

const MEDICATION_COURSE_OPTIONS: readonly {
  value: MedicationCourseState;
  label: () => string;
}[] = [
  { value: "current", label: m.medication_usage_current },
  { value: "past", label: m.medication_usage_past },
];

interface MedicationDateErrors {
  startDate?: string;
  endDate?: string;
}

function getMedicationDateErrors(args: {
  courseState: MedicationCourseState;
  startDate: string;
  endDate: string;
  today: string;
}): MedicationDateErrors {
  const errors: MedicationDateErrors = {};

  if (args.startDate && args.startDate > args.today) {
    errors.startDate = m.medication_date_future_error();
  }

  if (args.courseState === "past") {
    if (!args.endDate) {
      errors.endDate = m.medication_end_required();
    } else if (args.endDate > args.today) {
      errors.endDate = m.medication_date_future_error();
    } else if (args.startDate && args.endDate < args.startDate) {
      errors.endDate = m.medication_end_before_start_error();
    }
  }

  return errors;
}

function buildEffectivePeriod(
  courseState: MedicationCourseState,
  startDate: string,
  endDate: string,
  timeZone: string | undefined,
): MedicationCreateOptions["effectivePeriod"] {
  const start = toDateTimeStart(startDate, timeZone);
  const end = courseState === "past" ? toDateTimeEnd(endDate, timeZone) : undefined;

  if (!start && !end) {
    return undefined;
  }

  return { start, end };
}

interface AddMedicationsDialogProps {
  readonly personId: string;
  readonly patientId: string | null;
  readonly children?: React.ReactNode;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}

export function AddMedicationsDialog({
  personId,
  patientId,
  children,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: AddMedicationsDialogProps) {
  const [open, setOpen] = useControllableState({
    value: controlledOpen,
    defaultValue: false,
    onChange: controlledOnOpenChange,
  });
  const [saving, setSaving] = useState(false);
  const tags = useTerminologyTagList();
  const [courseState, setCourseState] = useState<MedicationCourseState>("current");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const { selectedOrg } = useOrg();
  const queryClient = useQueryClient();

  const today = todayDateInput(selectedOrg?.timezone);
  const dateErrors = getMedicationDateErrors({
    courseState,
    startDate,
    endDate,
    today,
  });
  const hasDateErrors = Object.values(dateErrors).some(Boolean);
  const canSubmit = tags.tags.length > 0 && !hasDateErrors;

  const resetForm = () => {
    tags.resetTags();
    setCourseState("current");
    setStartDate("");
    setEndDate("");
  };

  const handleSubmit = async () => {
    if (!canSubmit || !patientId) {
      if (!patientId) {
        toast.error(m.onboarding_error());
      }
      return;
    }

    setSaving(true);
    try {
      await createMedicationsFromTags(tags.tags, patientId, selectedOrg?.id ?? "", {
        status: "RECORDED",
        effectivePeriod: buildEffectivePeriod(
          courseState,
          startDate,
          endDate,
          selectedOrg?.timezone,
        ),
      });

      await invalidatePersonDetail(queryClient, personId);

      toast.success(m.medication_add_success());
      setOpen(false);
      resetForm();
    } catch {
      toast.error(m.onboarding_error());
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      trigger={children === undefined ? undefined : (children as React.ReactElement)}
      title={m.medication_dialog_title()}
      onSubmit={handleSubmit}
      submitDisabled={!canSubmit}
      saving={saving}
    >
      <FieldGroup>
        <TerminologyTagInput
          label={m.medication_list_label()}
          placeholder={m.medication_field_placeholder()}
          tags={tags.tags}
          onAdd={tags.addTag}
          onRemove={tags.removeTag}
          organizationId={selectedOrg?.id ?? ""}
          conceptContext="MEDICATION"
          addLabel={m.common_add()}
          disabled={saving}
        />

        <Field>
          <FieldLabel>{m.medication_usage_label()}</FieldLabel>
          <Select
            value={courseState}
            onValueChange={(value) => {
              const nextState = (value ?? "current") as MedicationCourseState;
              setCourseState(nextState);
              if (nextState === "current") {
                setEndDate("");
              }
            }}
            disabled={saving}
            items={MEDICATION_COURSE_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label(),
            }))}
          >
            <SelectTrigger className="w-full" disabled={saving}>
              <SelectValue />
            </SelectTrigger>
            <SelectPositioner>
              <SelectContent>
                {MEDICATION_COURSE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label()}
                  </SelectItem>
                ))}
              </SelectContent>
            </SelectPositioner>
          </Select>
        </Field>

        <Field data-invalid={Boolean(dateErrors.startDate)}>
          <FieldLabel>{m.medication_start_date()}</FieldLabel>
          <DatePickerString
            value={startDate}
            onChange={setStartDate}
            disabled={saving}
            endMonth={new Date()}
          />
          {dateErrors.startDate ? <FieldError>{dateErrors.startDate}</FieldError> : null}
        </Field>

        {courseState === "past" ? (
          <Field data-invalid={Boolean(dateErrors.endDate)}>
            <FieldLabel>{m.medication_end_date()}</FieldLabel>
            <DatePickerString
              value={endDate}
              onChange={setEndDate}
              disabled={saving}
              endMonth={new Date()}
            />
            {dateErrors.endDate ? <FieldError>{dateErrors.endDate}</FieldError> : null}
          </Field>
        ) : null}
      </FieldGroup>
    </FormDialog>
  );
}
