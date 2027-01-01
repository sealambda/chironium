import { useState } from "react";

import { type ServiceInput, saveService } from "@/features/scheduling/api/services-api";
import type { Schedule, Service } from "@/features/scheduling/api/setup-api";
import { useSchedulingAction } from "@/features/scheduling/hooks/use-scheduling";
import {
  hasVideoLinks,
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

import { ServiceProviders } from "./service-providers";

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

  const save = async () => {
    const input: ServiceInput = toServiceInput(form);
    if (
      await run((orgId) => saveService(orgId, service?.id ?? null, input), m.scheduling_saved())
    ) {
      onClose();
    }
  };

  const staffIds = schedules
    .filter(({ kind, bookable }) => kind === "STAFF" && bookable)
    .map(({ id }) => id);

  const numberFields = (fields: typeof SERVICE_NUMBERS) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map(({ key, label, min, max, decimal }) => (
        <Field key={key}>
          <FieldLabel htmlFor={`service-${key}`}>{label()}</FieldLabel>
          <Input
            id={`service-${key}`}
            type="number"
            min={min}
            max={max}
            step={decimal ? "any" : 1}
            value={form[key]}
            onChange={(event) => update({ [key]: event.target.value })}
          />
          {!form[key] ||
          Number(form[key]) < min ||
          Number(form[key]) > max ||
          (!decimal && !Number.isInteger(Number(form[key]))) ? (
            <p role="alert" className="text-sm text-destructive">
              {m.scheduling_range({ min, max })}
            </p>
          ) : null}
        </Field>
      ))}
    </div>
  );

  return (
    <FormDialog
      stickyFooter
      open={true}
      onOpenChange={(open) => !open && onClose()}
      title={service ? m.scheduling_service_edit() : m.scheduling_service_add()}
      description={service ? m.scheduling_service_edit_desc() : undefined}
      contentClassName="max-h-dvh overflow-y-auto sm:max-w-xl"
      onSubmit={save}
      submitDisabled={!(isValidService(form) && hasVideoLinks(form, staffIds))}
      saving={busy}
    >
      <FieldGroup className="gap-5">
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

        <div className="flex flex-col gap-4 border-t pt-4">
          <ServiceProviders form={form} schedules={schedules} onChange={update} />
        </div>

        <details className="group border-t pt-4" open={Boolean(service)}>
          <summary className="cursor-pointer text-base font-semibold">
            {m.scheduling_service_rules()}
          </summary>
          <div className="mt-4 flex flex-col gap-4">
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
          </div>
        </details>
        <ActionError message={error} />
      </FieldGroup>
    </FormDialog>
  );
}
