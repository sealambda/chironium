import { useState } from "react";

import { createResource, renameResource } from "@/features/scheduling/api/schedules-api";
import type { Schedule } from "@/features/scheduling/api/setup-api";
import { useSchedulingAction } from "@/features/scheduling/hooks/use-scheduling";
import { scheduleName } from "@/features/scheduling/model/schedules";
import { ActionError } from "@/features/scheduling/ui/action-error";
import * as m from "@/paraglide/messages";
import { Field, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { FormDialog } from "@/shared/ui/form-dialog";
import { Input } from "@/shared/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

type ResourceKind = "ROOM" | "EQUIPMENT";

/** Adds or renames a room or piece of equipment. */
export function ResourceDialog({
  resource,
  onClose,
}: Readonly<{ resource: Schedule | null; onClose: () => void }>) {
  const { run, error, busy } = useSchedulingAction();
  const [name, setName] = useState(resource?.name ?? "");
  const [kind, setKind] = useState<ResourceKind>("ROOM");

  const save = async () => {
    const saved = await run(
      (orgId) =>
        resource
          ? renameResource(orgId, resource.id, name.trim())
          : createResource(orgId, { kind, name: name.trim() }),
      m.scheduling_saved(),
    );
    if (saved) {
      onClose();
    }
  };

  return (
    <FormDialog
      open={true}
      onOpenChange={(open) => !open && onClose()}
      title={
        resource
          ? m.scheduling_rename_title({ name: scheduleName(resource) })
          : m.scheduling_resource_add()
      }
      onSubmit={save}
      submitDisabled={name.trim() === ""}
      saving={busy}
    >
      <FieldGroup>
        {resource ? null : (
          <ToggleGroup value={kind} onValueChange={(next) => setKind(next as ResourceKind)}>
            <ToggleGroupItem value="ROOM">{m.scheduling_room()}</ToggleGroupItem>
            <ToggleGroupItem value="EQUIPMENT">{m.scheduling_equipment()}</ToggleGroupItem>
          </ToggleGroup>
        )}
        <Field>
          <FieldLabel htmlFor="resource-name">{m.scheduling_resource_name()}</FieldLabel>
          <Input
            id="resource-name"
            maxLength={100}
            value={name}
            placeholder={m.scheduling_resource_name_placeholder()}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <ActionError message={error} />
      </FieldGroup>
    </FormDialog>
  );
}
