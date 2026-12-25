import { useState } from "react";

import {
  type Schedule,
  type Service,
  type ServiceInput,
  saveService,
} from "@/features/scheduling/api/scheduling-api";
import { useSchedulingAction } from "@/features/scheduling/hooks/use-scheduling";
import { byName, scheduleName } from "@/features/scheduling/model/schedules";
import {
  isValidService,
  SERVICE_NUMBERS,
  type ServiceForm,
  toServiceForm,
  toServiceInput,
} from "@/features/scheduling/model/service-form";
import { ActionError } from "@/features/scheduling/ui/action-error";
import * as m from "@/paraglide/messages";
import { Checkbox } from "@/shared/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { FormDialog } from "@/shared/ui/form-dialog";
import { Input } from "@/shared/ui/input";

interface ServiceDialogProps {
  service: Service | null;
  schedules: Schedule[];
  onClose: () => void;
}

const MAIN_NUMBERS = SERVICE_NUMBERS.slice(0, 4);
const RULE_NUMBERS = SERVICE_NUMBERS.slice(4);

/** Creates or edits a service: what it is, who and what it needs, and its booking rules. */
export function ServiceDialog({ service, schedules, onClose }: Readonly<ServiceDialogProps>) {
  const { run, error, busy } = useSchedulingAction();
  const [form, setForm] = useState<ServiceForm>(() => toServiceForm(service));
  const update = (changes: Partial<ServiceForm>) => setForm((prev) => ({ ...prev, ...changes }));

  const toggle = (id: string, checked: boolean) =>
    update({
      scheduleIds: checked
        ? [...form.scheduleIds, id]
        : form.scheduleIds.filter((candidate) => candidate !== id),
    });

  const save = async () => {
    const input: ServiceInput = toServiceInput(form);
    if (
      await run((orgId) => saveService(orgId, service?.id ?? null, input), m.scheduling_saved())
    ) {
      onClose();
    }
  };

  const groups = [
    { title: m.scheduling_practitioners(), kinds: ["STAFF"] },
    { title: m.scheduling_rooms(), kinds: ["ROOM"] },
    { title: m.scheduling_equipment(), kinds: ["EQUIPMENT"] },
  ]
    .map(({ title, kinds }) => ({
      title,
      options: schedules
        .filter((schedule) => kinds.includes(schedule.kind) && schedule.bookable)
        .sort(byName),
    }))
    .filter(({ options }) => options.length > 0);

  const hasStaff = schedules.some(
    ({ id, kind, bookable }) => kind === "STAFF" && bookable && form.scheduleIds.includes(id),
  );

  const numberFields = (fields: typeof SERVICE_NUMBERS) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map(({ key, label, min, max }) => (
        <Field key={key}>
          <FieldLabel htmlFor={`service-${key}`}>{label()}</FieldLabel>
          <Input
            id={`service-${key}`}
            type="number"
            min={min}
            max={max}
            value={form[key]}
            onChange={(event) => update({ [key]: event.target.value })}
          />
        </Field>
      ))}
    </div>
  );

  return (
    <FormDialog
      open={true}
      onOpenChange={(open) => !open && onClose()}
      title={service ? m.scheduling_service_edit() : m.scheduling_service_add()}
      description={service ? m.scheduling_service_edit_desc() : undefined}
      contentClassName="max-h-dvh overflow-y-auto sm:max-w-xl"
      onSubmit={save}
      submitDisabled={!isValidService(form)}
      saving={busy}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="service-name">{m.scheduling_service_name()}</FieldLabel>
          <Input
            id="service-name"
            maxLength={100}
            value={form.name}
            placeholder={m.scheduling_service_name_placeholder()}
            onChange={(event) => update({ name: event.target.value })}
          />
        </Field>
        {numberFields(MAIN_NUMBERS)}

        <div className="flex flex-col gap-3">
          <div>
            <p className="text-sm font-medium">{m.scheduling_service_provided_by()}</p>
            <p className="text-sm text-muted-foreground">{m.scheduling_service_needs_hint()}</p>
          </div>
          {hasStaff ? null : (
            <p className="text-sm text-warning-muted-foreground">
              {m.scheduling_service_needs_staff()}
            </p>
          )}
          {groups.map(({ title, options }) => (
            <fieldset key={title} className="flex flex-col gap-2">
              <legend className="mb-1 text-xs text-muted-foreground uppercase">{title}</legend>
              {options.map((schedule) => (
                <Field key={schedule.id} orientation="horizontal">
                  <Checkbox
                    id={`service-schedule-${schedule.id}`}
                    checked={form.scheduleIds.includes(schedule.id)}
                    onCheckedChange={(checked) => toggle(schedule.id, checked === true)}
                  />
                  <FieldLabel htmlFor={`service-schedule-${schedule.id}`}>
                    {scheduleName(schedule)}
                  </FieldLabel>
                </Field>
              ))}
            </fieldset>
          ))}
        </div>

        <p className="text-sm font-medium">{m.scheduling_service_rules()}</p>
        {numberFields(RULE_NUMBERS)}
        <Field orientation="horizontal">
          <Checkbox
            id="service-staff-only"
            checked={form.staffOnly}
            onCheckedChange={(checked) => update({ staffOnly: checked === true })}
          />
          <FieldLabel htmlFor="service-staff-only">{m.scheduling_staff_only()}</FieldLabel>
        </Field>
        <FieldDescription>{m.scheduling_service_rules_hint()}</FieldDescription>
        <ActionError message={error} />
      </FieldGroup>
    </FormDialog>
  );
}
