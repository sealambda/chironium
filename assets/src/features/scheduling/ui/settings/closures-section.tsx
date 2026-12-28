import { addDays, parseISO } from "date-fns";
import { useState } from "react";

import { type Closure, createClosure, deleteClosure } from "@/features/scheduling/api/closures-api";
import type { Schedule } from "@/features/scheduling/api/setup-api";
import {
  useClosures,
  useSchedulingAction,
  useSchedulingOrg,
} from "@/features/scheduling/hooks/use-scheduling";
import { closurePeriod } from "@/features/scheduling/model/closure-period";
import { byName, scheduleName } from "@/features/scheduling/model/schedules";
import { ActionError } from "@/features/scheduling/ui/action-error";
import { LoadError } from "@/features/scheduling/ui/load-error";
import { OptionSelect } from "@/features/scheduling/ui/option-select";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { DatePickerString } from "@/shared/ui/date-picker";
import { Field, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { FormDialog } from "@/shared/ui/form-dialog";
import { Input } from "@/shared/ui/input";
import {
  toDateInput,
  toDateTimeInput,
  toDateTimeStart,
  todayDateInput,
} from "@/shared/utils/date-time-input";
import { formatDay } from "@/shared/utils/zoned-format";

import { ConfirmDeleteDialog } from "./confirm-delete-dialog";
import { SettingsRow, SettingsSection } from "./settings-section";

const EVERYONE = "everyone";

export function ClosuresSection({ schedules }: Readonly<{ schedules: Schedule[] }>) {
  const { timeZone } = useSchedulingOrg();
  const { data = [], isError, refetch } = useClosures();
  const [isAdding, setIsAdding] = useState(false);
  const [deleting, setDeleting] = useState<Closure | null>(null);

  // Closures of a deleted room no longer matter.
  const closures = data.filter(
    ({ scheduleId }) => !scheduleId || schedules.some(({ id }) => id === scheduleId),
  );
  const nameOf = (closure: Closure) => {
    const schedule = schedules.find(({ id }) => id === closure.scheduleId);
    return schedule ? scheduleName(schedule) : m.scheduling_closure_everyone();
  };

  return (
    <>
      {isError ? (
        <LoadError message={m.scheduling_closures_load_error()} onRetry={() => void refetch()} />
      ) : null}
      <SettingsSection
        title={m.scheduling_closures()}
        description={m.scheduling_closures_desc()}
        addLabel={m.scheduling_closure_add()}
        onAdd={() => setIsAdding(true)}
        empty={m.scheduling_closures_empty()}
        isEmpty={closures.length === 0 && !isError}
      >
        {closures.map((closure) => (
          <SettingsRow
            key={closure.id}
            title={[nameOf(closure), closure.reason].filter(Boolean).join(" · ")}
            detail={closurePeriod(closure, timeZone)}
          >
            <Button size="sm" variant="ghost" onClick={() => setDeleting(closure)}>
              {m.common_delete()}
            </Button>
          </SettingsRow>
        ))}
      </SettingsSection>
      {isAdding ? <ClosureDialog schedules={schedules} onClose={() => setIsAdding(false)} /> : null}
      {deleting ? (
        <ConfirmDeleteDialog
          name={deleting.reason ?? closurePeriod(deleting, timeZone)}
          description={m.scheduling_closure_delete_desc()}
          onDelete={(organizationId) => deleteClosure(organizationId, deleting.id)}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </>
  );
}

function ClosureDialog({
  schedules,
  onClose,
}: Readonly<{ schedules: Schedule[]; onClose: () => void }>) {
  const { timeZone } = useSchedulingOrg();
  const { run, error, busy } = useSchedulingAction();
  const [who, setWho] = useState(EVERYONE);
  const [reason, setReason] = useState("");
  const [isAllDay, setIsAllDay] = useState(true);
  const [from, setFrom] = useState(todayDateInput(timeZone));
  const [to, setTo] = useState(todayDateInput(timeZone));
  const [fromTime, setFromTime] = useState("09:00");
  const [toTime, setToTime] = useState("13:00");

  const startsAt = isAllDay
    ? toDateTimeStart(from, timeZone)
    : toDateTimeInput(from, fromTime, timeZone);
  // A whole last day ends when the next one starts.
  const endsAt = isAllDay
    ? toDateTimeStart(to && toDateInput(addDays(parseISO(to), 1)), timeZone)
    : toDateTimeInput(to, toTime, timeZone);
  const isValid =
    (isAllDay || [fromTime, toTime].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) &&
    Boolean(startsAt && endsAt && new Date(startsAt) < new Date(endsAt));

  const save = async () => {
    if (!(isValid && startsAt && endsAt)) {
      return;
    }
    const saved = await run(
      (orgId) =>
        createClosure(orgId, {
          startsAt,
          endsAt,
          reason: reason.trim() || null,
          scheduleId: who === EVERYONE ? null : who,
        }),
      m.scheduling_saved(),
    );
    if (saved) {
      onClose();
    }
  };

  return (
    <FormDialog
      stickyFooter
      open={true}
      onOpenChange={(open) => !open && onClose()}
      title={m.scheduling_closure_add()}
      description={m.scheduling_closure_add_desc()}
      onSubmit={save}
      submitDisabled={!isValid}
      saving={busy}
    >
      <FieldGroup>
        <Field>
          <FieldLabel>{m.scheduling_closure_who()}</FieldLabel>
          <OptionSelect
            label={m.scheduling_closure_who()}
            value={who}
            options={[
              { value: EVERYONE, label: m.scheduling_closure_everyone() },
              ...schedules
                .filter((schedule) => schedule.bookable)
                .sort(byName)
                .map((schedule) => ({ value: schedule.id, label: scheduleName(schedule) })),
            ]}
            onChange={setWho}
          />
        </Field>
        <Field orientation="horizontal">
          <Checkbox
            id="closure-all-day"
            checked={isAllDay}
            onCheckedChange={(checked) => setIsAllDay(checked === true)}
          />
          <FieldLabel htmlFor="closure-all-day">{m.scheduling_closure_all_day()}</FieldLabel>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel>{m.scheduling_closure_from()}</FieldLabel>
            <DatePickerString
              value={from}
              onChange={(next) => {
                setFrom(next);
                if (next > to) {
                  setTo(next);
                }
              }}
              inputTestId="closure-from"
            />
            {isAllDay ? null : (
              <Input
                placeholder="HH:mm"
                maxLength={5}
                aria-label={m.scheduling_closure_from_time()}
                value={fromTime}
                onChange={(event) => setFromTime(event.target.value)}
              />
            )}
          </Field>
          <Field>
            <FieldLabel>{m.scheduling_closure_to()}</FieldLabel>
            <DatePickerString value={to} onChange={setTo} inputTestId="closure-to" />
            {isAllDay ? null : (
              <Input
                placeholder="HH:mm"
                maxLength={5}
                aria-label={m.scheduling_closure_to_time()}
                value={toTime}
                onChange={(event) => setToTime(event.target.value)}
              />
            )}
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="closure-reason">{m.scheduling_closure_reason()}</FieldLabel>
          <Input
            id="closure-reason"
            maxLength={200}
            value={reason}
            placeholder={m.scheduling_closure_reason_placeholder()}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        {isValid ? (
          <p className="text-sm font-medium">
            {[...new Set([from, to])].map((date) => formatDay(date, "EEE d MMM yyyy")).join(" – ")}{" "}
            · {timeZone}
          </p>
        ) : (
          <p className="text-sm text-destructive">{m.scheduling_closure_invalid()}</p>
        )}
        <ActionError message={error} />
      </FieldGroup>
    </FormDialog>
  );
}
