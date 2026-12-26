import { useState } from "react";

import {
  bookAppointment,
  bookSeries,
  type PatientOption,
  type Schedule,
  type SchedulingSetup,
} from "@/features/scheduling/api/scheduling-api";
import { useRequestId } from "@/features/scheduling/hooks/use-request-id";
import { useSchedulingAction, useSchedulingOrg } from "@/features/scheduling/hooks/use-scheduling";
import { bookingChoices, offeredServices } from "@/features/scheduling/model/booking-choices";
import { scheduleName } from "@/features/scheduling/model/schedules";
import { ActionError } from "@/features/scheduling/ui/action-error";
import { OptionSelect } from "@/features/scheduling/ui/option-select";
import * as m from "@/paraglide/messages";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { FormDialog } from "@/shared/ui/form-dialog";
import { isoToDateInput, todayDateInput } from "@/shared/utils/date-time-input";

import { FreeTimePicker } from "./free-time-picker";
import { PatientPicker } from "./patient-picker";
import { NO_SERIES, RepeatFields } from "./repeat-fields";

/** What is already known when the dialog opens. */
export interface BookingDraft {
  scheduleId?: string;
  startsAt?: string;
  date?: string;
  patient?: PatientOption;
}

interface BookAppointmentDialogProps {
  setup: SchedulingSetup;
  draft: BookingDraft;
  onClose: () => void;
}

function initialDate(draft: BookingDraft, timeZone: string): string {
  return draft.startsAt
    ? isoToDateInput(draft.startsAt, timeZone)
    : (draft.date ?? todayDateInput(timeZone));
}

/** A single choice needs no choosing. */
function onlyId(options: { id: string }[]): string {
  return options.length === 1 ? (options[0]?.id ?? "") : "";
}

/** Books an appointment, schedules a group session, or repeats either every few weeks. */
export function BookAppointmentDialog({
  setup,
  draft,
  onClose,
}: Readonly<BookAppointmentDialogProps>) {
  const { timeZone } = useSchedulingOrg();
  const { run, error, busy } = useSchedulingAction();
  const requestIdFor = useRequestId();

  const services = offeredServices(setup, draft.scheduleId);
  const [serviceId, setServiceId] = useState(() => onlyId(services));
  const [wantedId, setWantedId] = useState(draft.scheduleId ?? "");
  const [patient, setPatient] = useState<PatientOption | null>(draft.patient ?? null);
  const [startsAt, setStartsAt] = useState<string | null>(draft.startsAt ?? null);
  const [date, setDate] = useState(() => initialDate(draft, timeZone));
  const [repeats, setRepeats] = useState(false);
  const [intervalWeeks, setIntervalWeeks] = useState("1");
  const [occurrences, setOccurrences] = useState("10");
  const [series, setSeries] = useState(NO_SERIES);

  const service = services.find((candidate) => candidate.id === serviceId);
  const { room, staffOptions, staffValue, scheduleId } = bookingChoices(setup, service, wantedId);
  const isGroup = service !== undefined && service.places > 1;
  const hasTimes = repeats ? series.starts.length > 0 : startsAt !== null;

  // A time picked on another day would no longer be on screen.
  const changeDate = (next: string) => {
    setDate(next);
    setStartsAt(null);
  };
  const isReady = service !== undefined && hasTimes && (isGroup || patient !== null);

  const book = (organizationId: string): Promise<unknown> => {
    // A session starts empty: patients get their places afterwards.
    const common = { serviceId, scheduleId, clientId: isGroup ? undefined : patient?.id };
    if (repeats) {
      const input = {
        ...common,
        staffId: series.staffId,
        startsAt: series.starts,
        intervalWeeks: Number(intervalWeeks),
      };
      return bookSeries(organizationId, { ...input, requestId: requestIdFor(input) });
    }
    const single = { ...common, startsAt: startsAt ?? "" };
    return bookAppointment(organizationId, { ...single, requestId: requestIdFor(single) });
  };

  const submit = async () => {
    const message = repeats
      ? m.scheduling_booked_series({ count: series.starts.length })
      : m.scheduling_booked();
    if (await run(book, message)) {
      onClose();
    }
  };

  return (
    <FormDialog
      open={true}
      onOpenChange={(open) => !open && onClose()}
      title={m.scheduling_book_title()}
      contentClassName="max-h-dvh overflow-y-auto sm:max-w-xl"
      onSubmit={submit}
      submitLabel={
        repeats ? m.scheduling_book_series({ count: series.starts.length }) : m.scheduling_book()
      }
      submitDisabled={!isReady}
      saving={busy}
    >
      <FieldGroup>
        <Field>
          <FieldLabel>{m.scheduling_service()}</FieldLabel>
          <OptionSelect
            label={m.scheduling_service()}
            value={serviceId}
            placeholder={m.scheduling_service_placeholder()}
            options={services.map(({ id, name, durationMinutes }) => ({
              value: id,
              label: m.scheduling_service_option({ name, minutes: durationMinutes }),
            }))}
            onChange={setServiceId}
          />
          {services.length === 0 ? (
            <FieldDescription>{m.scheduling_no_services_here()}</FieldDescription>
          ) : null}
        </Field>

        {service ? (
          <>
            <ProviderField
              room={room}
              value={staffValue}
              options={staffOptions}
              onChange={setWantedId}
            />
            {isGroup ? (
              <p className="text-sm text-muted-foreground">
                {m.scheduling_group_hint({ places: service.places })}
              </p>
            ) : (
              <Field>
                <FieldLabel>{m.scheduling_patient()}</FieldLabel>
                <PatientPicker value={patient} onChange={setPatient} />
              </Field>
            )}
            <FreeTimePicker
              target={{ serviceId, scheduleId }}
              date={date}
              onDateChange={changeDate}
              value={startsAt}
              onChange={setStartsAt}
            />
          </>
        ) : null}

        {service && startsAt ? (
          <RepeatFields
            repeats={repeats}
            onRepeatsChange={setRepeats}
            intervalWeeks={intervalWeeks}
            occurrences={occurrences}
            onIntervalChange={setIntervalWeeks}
            onOccurrencesChange={setOccurrences}
            target={{ serviceId, scheduleId, startsAt }}
            minutes={service.setupMinutes + service.durationMinutes + service.cleanupMinutes}
            onSeriesChange={setSeries}
          />
        ) : null}

        {scheduleId === series.staffId ? null : (
          <SeriesStaffHint schedule={setup.schedules.find(({ id }) => id === series.staffId)} />
        )}

        <ActionError message={error} />
      </FieldGroup>
    </FormDialog>
  );
}

/** Tells who was picked when "Anyone available" repeats. */
function SeriesStaffHint({ schedule }: Readonly<{ schedule: Schedule | undefined }>) {
  return schedule ? (
    <p className="text-sm text-muted-foreground">
      {m.scheduling_series_staff({ name: scheduleName(schedule) })}
    </p>
  ) : null;
}

interface ProviderFieldProps {
  /** Set when a room was clicked: then any free practitioner will do. */
  room: Schedule | undefined;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

function ProviderField({ room, value, options, onChange }: Readonly<ProviderFieldProps>) {
  if (room) {
    return (
      <p className="text-sm text-muted-foreground">
        {m.scheduling_in_room({ room: scheduleName(room) })}
      </p>
    );
  }
  return (
    <Field>
      <FieldLabel>{m.scheduling_practitioner()}</FieldLabel>
      <OptionSelect
        label={m.scheduling_practitioner()}
        value={value}
        options={options}
        onChange={onChange}
      />
    </Field>
  );
}
