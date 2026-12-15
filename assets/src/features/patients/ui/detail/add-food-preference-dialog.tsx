import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { createFoodObservations } from "@/features/patients/api/food-preferences-api";
import { useTerminologyTagList } from "@/features/patients/hooks/use-terminology-tag-list";
import { TerminologyTagInput } from "@/features/patients/ui/terminology-tag-input";
import { invalidatePersonDetail } from "@/features/patients/utils/person-detail-cache";
import * as m from "@/paraglide/messages";
import { useControllableState } from "@/shared/hooks/use-controllable-state";
import { useCurrentUser } from "@/shared/session/use-current-user";
import { useOrg } from "@/shared/session/use-org";
import { FormDialog } from "@/shared/ui/form-dialog";

interface AddFoodPreferenceDialogProps {
  readonly personId: string;
  readonly patientId: string | null;
  readonly children?: React.ReactNode;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}

export function AddFoodPreferenceDialog({
  personId,
  patientId,
  children,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: AddFoodPreferenceDialogProps) {
  const [open, setOpen] = useControllableState({
    value: controlledOpen,
    defaultValue: false,
    onChange: controlledOnOpenChange,
  });
  const [saving, setSaving] = useState(false);
  const included = useTerminologyTagList();
  const excluded = useTerminologyTagList();
  const { selectedOrg } = useOrg();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();

  const hasContent = included.tags.length > 0 || excluded.tags.length > 0;

  const resetForm = () => {
    included.resetTags();
    excluded.resetTags();
  };

  const handleSubmit = async () => {
    if (!hasContent || !patientId) {
      if (!patientId) {
        toast.error(m.onboarding_error());
      }
      return;
    }

    setSaving(true);
    try {
      await createFoodObservations(
        { included: included.tags, excluded: excluded.tags },
        patientId,
        selectedOrg?.id ?? "",
        user?.id ?? "",
        user?.name ?? "",
      );

      await invalidatePersonDetail(queryClient, personId);

      toast.success(m.food_preferences_add_success());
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
      title={m.food_preferences_dialog_title()}
      onSubmit={handleSubmit}
      submitDisabled={!hasContent}
      saving={saving}
    >
      <div className="flex flex-col gap-4">
        <TerminologyTagInput
          label={m.food_preferences_includes_label()}
          placeholder={m.field_food_included_placeholder()}
          tags={included.tags}
          onAdd={included.addTag}
          onRemove={included.removeTag}
          organizationId={selectedOrg?.id ?? ""}
          conceptContext="FOOD"
          addLabel={m.common_add()}
          disabled={saving}
        />
        <TerminologyTagInput
          label={m.food_preferences_avoids_label()}
          placeholder={m.field_food_excluded_placeholder()}
          tags={excluded.tags}
          onAdd={excluded.addTag}
          onRemove={excluded.removeTag}
          organizationId={selectedOrg?.id ?? ""}
          conceptContext="FOOD"
          addLabel={m.common_add()}
          disabled={saving}
        />
      </div>
    </FormDialog>
  );
}
