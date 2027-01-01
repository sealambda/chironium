import { useState } from "react";

import {
  type AppointmentDetails,
  moveAppointment,
  type SeriesScope,
} from "@/features/scheduling/api/appointments-api";
import type { SchedulingSetup } from "@/features/scheduling/api/setup-api";
import {
  type useSchedulingAction,
  useSchedulingOrg,
} from "@/features/scheduling/hooks/use-scheduling";
import { byName, scheduleName } from "@/features/scheduling/model/schedules";
import { TimeOptions, useTimeOptions } from "@/features/scheduling/ui/booking/free-time-picker";
import { OptionSelect } from "@/features/scheduling/ui/option-select";
import { ScopeChoice } from "@/features/scheduling/ui/scope-choice";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Field, FieldLabel } from "@/shared/ui/field";
import { isoToDateInput } from "@/shared/utils/date-time-input";

import { SeriesImpact, useImpact } from "./series-impact";

interface MoveAppointmentFormProps {
  appointment: AppointmentDetails;
  setup: SchedulingSetup;
  action: ReturnType<typeof useSchedulingAction>;
  onDone: () => void;
  onBack: () => void;
}

/** Picks a new time, and optionally another practitioner. */
export function MoveAppointmentForm({
  appointment,
  setup,
  action,
  onDone,
  onBack,
}: Readonly<MoveAppointmentFormProps>) {
  const { timeZone } = useSchedulingOrg();
  const [date, setDate] = useState(isoToDateInput(appointment.startsAt, timeZone));
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [scope, setScope] = useState<SeriesScope>("ONE");
  const impact = useImpact(appointment, scope, "move");

  const linked = new Set(
    setup.services
      .find((service) => service.id === appointment.serviceId)
      ?.schedules.map((schedule) => schedule.id),
  );
  const current = appointment.allocations.find(
    (allocation) => allocation.active && allocation.schedule.kind === "STAFF",
  )?.schedule.id;
  const staff = setup.schedules
    .filter(
      (schedule) =>
        schedule.kind === "STAFF" &&
        schedule.bookable &&
        schedule.manageable &&
        (linked.has(schedule.id) || schedule.id === current),
    )
    .sort(byName);
  const [chosenStaff, setChosenStaff] = useState(current ?? "");
  const staffId = staff.some((schedule) => schedule.id === chosenStaff)
    ? chosenStaff
    : (staff[0]?.id ?? "");

  const options = useTimeOptions(
    { appointmentId: appointment.id, scheduleId: staffId || undefined },
    date,
    startsAt,
  );
  // A time picked on another day would no longer be on screen.
  const changeDate = (next: string) => {
    setDate(next);
    setStartsAt(null);
  };

  const move = async () => {
    if (!startsAt || !options.valid || impact.disabled) {
      return;
    }
    const moved = await action.run(
      (orgId) =>
        moveAppointment(orgId, appointment.id, {
          startsAt,
          scope,
          expectedSeries: impact.expectedSeries,
          version: appointment.version,
          ...(staffId ? { scheduleId: staffId } : {}),
        }),
      m.scheduling_moved(),
    );
    if (moved) {
      onDone();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {staff.length > 1 || staffId !== current ? (
        <Field>
          <FieldLabel>{m.scheduling_practitioner()}</FieldLabel>
          <OptionSelect
            label={m.scheduling_practitioner()}
            value={staffId}
            options={staff.map((schedule) => ({
              value: schedule.id,
              label: scheduleName(schedule),
            }))}
            onChange={setChosenStaff}
          />
        </Field>
      ) : null}
      <TimeOptions
        options={options}
        date={date}
        onDateChange={changeDate}
        value={startsAt}
        onChange={setStartsAt}
      />
      {appointment.seriesId ? <ScopeChoice value={scope} onChange={setScope} /> : null}
      {scope === "LATER" ? <SeriesImpact impact={impact} startsAt={startsAt} /> : null}
      {scope === "LATER" ? (
        <p className="text-sm text-muted-foreground">{m.scheduling_move_later_hint()}</p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onBack} disabled={action.busy}>
          {m.common_back()}
        </Button>
        <Button
          onClick={() => void move()}
          disabled={!options.valid || impact.disabled}
          loading={action.busy}
        >
          {scope === "LATER"
            ? m.scheduling_move_many({ count: impact.rows.length })
            : m.scheduling_move_confirm()}
        </Button>
      </div>
    </div>
  );
}
