import { useState } from "react";

import {
  addAttendee,
  bookAppointment,
  bookSeries,
} from "@/features/scheduling/api/appointments-api";
import type { PatientOption } from "@/features/scheduling/api/patient-search-api";
import type { Schedule, SchedulingSetup } from "@/features/scheduling/api/setup-api";
import { useRequestId } from "@/features/scheduling/hooks/use-request-id";
import {
  useSchedulingAction,
  useSchedulingOrg,
  useUpcoming,
} from "@/features/scheduling/hooks/use-scheduling";
import { bookingChoices, offeredServices } from "@/features/scheduling/model/booking-choices";
import { scheduleName } from "@/features/scheduling/model/schedules";
import { ActionError } from "@/features/scheduling/ui/action-error";
import { LoadError } from "@/features/scheduling/ui/load-error";
import { OptionSelect } from "@/features/scheduling/ui/option-select";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { FormDialog } from "@/shared/ui/form-dialog";
import { isoToDateInput, todayDateInput } from "@/shared/utils/date-time-input";
import { formatStart } from "@/shared/utils/zoned-format";

import { TimeOptions, useTimeOptions } from "./free-time-picker";
import { PatientPicker } from "./patient-picker";
import { NO_SERIES, RepeatFields } from "./repeat-fields";

/** What is already known when the dialog opens. */
export interface BookingDraft {
  serviceIds?: string[];
  scheduleId?: string;
  preferredStaffId?: string;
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
  const services = offeredServices(setup, draft.scheduleId).filter(
    (s) => !draft.serviceIds || draft.serviceIds.includes(s.id),
  );
  const [serviceId, setServiceId] = useState(() => onlyId(services));

  const service = services.find((candidate) => candidate.id === serviceId);
  const field = (
    <Field>
      <FieldLabel>{m.scheduling_service()}</FieldLabel>
      {services.length === 1 && service ? (
        <p className="text-sm" data-testid="only-service">
          {m.scheduling_service_option({ name: service.name, minutes: service.durationMinutes })}
        </p>
      ) : (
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
      )}
      {services.length === 0 ? (
        <FieldDescription>{m.scheduling_no_services_here()}</FieldDescription>
      ) : null}
    </Field>
  );
  if (service && service.places > 1 && draft.patient) {
    return (
      <Enrollment key={serviceId} serviceId={serviceId} joining={draft.patient} onClose={onClose}>
        {field}
      </Enrollment>
    );
  }
  return (
    <NewAppointment setup={setup} draft={draft} onClose={onClose} service={service}>
      {field}
    </NewAppointment>
  );
}

type ServiceField = { children: React.ReactNode };

function Enrollment({
  serviceId,
  joining,
  onClose,
  children,
}: Readonly<ServiceField & { serviceId: string; joining: PatientOption; onClose: () => void }>) {
  const { timeZone } = useSchedulingOrg();
  const { run, error, busy } = useSchedulingAction();
  const sessions = useUpcoming({
    appointment: { serviceId: { eq: serviceId } },
    schedule: { kind: { eq: "STAFF" } },
  });
  const available = (sessions.isSuccess ? sessions.data : []).filter(
    ({ schedule, appointment: a }) =>
      schedule.manageable &&
      a &&
      a.placesTaken < a.places &&
      !a.attendees.some(
        (person) => person.patient.id === joining.id && person.status !== "CANCELLED",
      ),
  );
  const [sessionId, setSessionId] = useState("");

  const ready =
    !sessions.isError &&
    !sessions.isFetching &&
    available.some((a) => a.appointmentId === sessionId);
  async function submit() {
    if (
      ready &&
      (await run(
        (org) => addAttendee(org, { appointmentId: sessionId, clientId: joining.id }),
        m.scheduling_attendee_added(),
      ))
    ) {
      onClose();
    }
  }
  return (
    <FormDialog
      open
      stickyFooter
      onOpenChange={(open) => !open && onClose()}
      title={m.scheduling_book_title()}
      contentClassName="max-h-dvh overflow-y-auto sm:max-w-xl"
      onSubmit={submit}
      submitLabel={m.scheduling_book()}
      submitDisabled={!ready}
      saving={busy}
    >
      <FieldGroup>
        {children}
        <div className="flex flex-col gap-3">
          <p className="font-medium">{m.scheduling_join_group({ name: joining.name })}</p>
          {sessions.isError ? (
            <LoadError
              message={m.scheduling_appointments_load_error()}
              onRetry={() => void sessions.refetch()}
            />
          ) : null}
          {sessions.isPending ? <p>{m.common_loading()}</p> : null}
          {sessions.isSuccess && available.length === 0 ? <p>{m.scheduling_no_group()}</p> : null}
          {available.map(({ appointmentId, schedule, appointment: a }) =>
            a ? (
              <Button
                key={appointmentId}
                className="h-auto flex-wrap justify-start text-start whitespace-normal"
                variant={sessionId === appointmentId ? "default" : "outline"}
                aria-pressed={sessionId === appointmentId}
                onClick={() => setSessionId(appointmentId)}
              >
                {formatStart(a.startsAt, timeZone)} · {scheduleName(schedule)} ·{" "}
                {m.booking_places_left({ count: a.places - a.placesTaken })}
              </Button>
            ) : null,
          )}
        </div>
        <ActionError message={error} />
      </FieldGroup>
    </FormDialog>
  );
}

function repeatSelection(
  service: SchedulingSetup["services"][number] | undefined,
  startsAt: string | null,
  options: ReturnType<typeof useTimeOptions>,
) {
  return service && startsAt && (options.valid || options.isFetching)
    ? { service, startsAt }
    : null;
}
function bookLabel(repeats: boolean, count: number) {
  if (!repeats) {
    return m.scheduling_book();
  }
  return count ? m.scheduling_book_series({ count }) : m.scheduling_repeat();
}

function NewAppointment({
  setup,
  draft,
  onClose,
  service,
  children,
}: Readonly<
  BookAppointmentDialogProps &
    ServiceField & { service: SchedulingSetup["services"][number] | undefined }
>) {
  const serviceId = service?.id ?? "";
  const { timeZone } = useSchedulingOrg();
  const { run, error, busy } = useSchedulingAction();
  const requestIdFor = useRequestId();

  const [wantedId, setWantedId] = useState(draft.scheduleId ?? draft.preferredStaffId ?? "");
  const [patient, setPatient] = useState<PatientOption | null>(draft.patient ?? null);
  const [startsAt, setStartsAt] = useState<string | null>(draft.startsAt ?? null);
  const [date, setDate] = useState(() => initialDate(draft, timeZone));
  const [repeats, setRepeats] = useState(false);
  const [intervalWeeks, setIntervalWeeks] = useState("1");
  const [occurrences, setOccurrences] = useState("2");
  const [series, setSeries] = useState(NO_SERIES);

  const { room, staffOptions, staffValue, scheduleId } = bookingChoices(setup, service, wantedId);
  const isGroup = service !== undefined && service.places > 1;

  const hasTimes = repeats ? series.starts.length > 0 : startsAt !== null;

  const options = useTimeOptions({ serviceId: serviceId, scheduleId }, date, startsAt);
  const repeatTarget = repeatSelection(service, startsAt, options);
  // A time picked on another day would no longer be on screen.
  const changeDate = (next: string) => {
    setDate(next);
    setStartsAt(null);
  };
  const isReady = Boolean(service && options.valid && hasTimes && (isGroup || patient));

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
    if (!isReady) {
      return;
    }
    const message = repeats
      ? m.scheduling_booked_series({ count: series.starts.length })
      : m.scheduling_booked();
    if (await run(book, message)) {
      onClose();
    }
  };

  return (
    <FormDialog
      stickyFooter
      open={true}
      onOpenChange={(open) => !open && onClose()}
      title={m.scheduling_book_title()}
      description={startsAt ? formatStart(startsAt, timeZone) : undefined}
      contentClassName="max-h-dvh overflow-y-auto sm:max-w-xl"
      onSubmit={submit}
      submitLabel={bookLabel(repeats, series.starts.length)}
      submitDisabled={!isReady}
      saving={busy}
    >
      <FieldGroup>
        {children}
        {service ? (
          <>
            <ProviderField
              room={room}
              value={staffValue}
              options={staffOptions}
              onChange={setWantedId}
            />
            <ResourceSummary setup={setup} service={service} selected={room} />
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
            <TimeOptions
              options={options}
              date={date}
              onDateChange={changeDate}
              value={startsAt}
              onChange={setStartsAt}
            />
          </>
        ) : null}

        {repeatTarget ? (
          <RepeatFields
            repeats={repeats}
            onRepeatsChange={setRepeats}
            intervalWeeks={intervalWeeks}
            occurrences={occurrences}
            onIntervalChange={setIntervalWeeks}
            onOccurrencesChange={setOccurrences}
            target={{ serviceId, scheduleId, startsAt: repeatTarget.startsAt }}
            minutes={
              repeatTarget.service.setupMinutes +
              repeatTarget.service.durationMinutes +
              repeatTarget.service.cleanupMinutes
            }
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
        {room.kind === "EQUIPMENT"
          ? m.scheduling_equipment_booking({ equipment: scheduleName(room) })
          : m.scheduling_in_room({ room: scheduleName(room) })}
      </p>
    );
  }
  if (options.length === 1) {
    return (
      <Field>
        <FieldLabel>{m.scheduling_practitioner()}</FieldLabel>
        <p className="text-sm">{options[0]?.label}</p>
      </Field>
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

function ResourceSummary({
  setup,
  service,
  selected,
}: Readonly<{
  setup: SchedulingSetup;
  service: SchedulingSetup["services"][number];
  selected?: Schedule;
}>) {
  const linked = setup.schedules.filter(
    (s) => s.bookable && service.schedules.some((link) => link.id === s.id),
  );
  const fields = [
    { kind: "ROOM", label: m.scheduling_room() },
    { kind: "EQUIPMENT", label: m.scheduling_equipment() },
  ];
  return fields.map(({ kind, label }) => {
    const choices = linked.filter((s) => s.kind === kind);
    if (!choices.length || selected?.kind === kind) {
      return null;
    }
    const single = choices.length === 1 ? choices[0] : undefined;
    return (
      <Field key={kind}>
        <FieldLabel>{label}</FieldLabel>
        <p className="text-sm">{single ? scheduleName(single) : m.scheduling_resource_auto()}</p>
      </Field>
    );
  });
}
