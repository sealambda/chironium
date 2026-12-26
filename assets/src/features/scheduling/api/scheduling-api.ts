import { graphql, type ResultOf, type VariablesOf } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";
import { formatPersonName } from "@/shared/utils/person-utils";

// ─── Queries ─────────────────────────────────────────────────────────

const SchedulingSetupQuery = graphql(`
  query SchedulingSetup {
    listServices(sort: [{ field: NAME, order: ASC }]) {
      id
      name
      durationMinutes
      places
      setupMinutes
      cleanupMinutes
      intervalMinutes
      horizonDays
      minimumNoticeMinutes
      cancellationNoticeMinutes
      staffOnly
      online
      videoLinks {
        scheduleId
        url
      }
      schedules {
        id
      }
    }
    listSchedules {
      id
      kind
      name
      bookable
      manageable
      practitioner {
        name {
          given
          family
          text
        }
      }
      workingHours(sort: [{ field: WEEKDAY, order: ASC }, { field: STARTS_AT, order: ASC }]) {
        weekday
        startsAt
        endsAt
      }
    }
  }
`);

const CalendarQuery = graphql(`
  query Calendar($from: DateTime!, $to: DateTime!) {
    listCalendar(from: $from, to: $to, sort: [{ field: STARTS_AT, order: ASC }]) {
      id
      startsAt
      endsAt
      scheduleId
      appointmentId
      appointment {
        startsAt
        endsAt
        places
        placesTaken
        status
        seriesId
        service {
          name
        }
        attendees {
          status
          patient {
            person {
              name {
                given
                family
                text
              }
            }
          }
        }
      }
    }
    listClosures(from: $from, sort: [{ field: STARTS_AT, order: ASC }]) {
      id
      startsAt
      endsAt
      reason
      scheduleId
    }
  }
`);

const OrphanedAppointmentsQuery = graphql(`
  query OrphanedAppointments {
    listOrphanedAllocations(sort: [{ field: STARTS_AT, order: ASC }]) {
      id
      startsAt
      appointmentId
      appointment {
        startsAt
      }
      schedule {
        kind
        name
        practitioner {
          name {
            given
            family
            text
          }
        }
      }
    }
  }
`);

const ClosuresQuery = graphql(`
  query Closures($from: DateTime!) {
    listClosures(from: $from, sort: [{ field: STARTS_AT, order: ASC }]) {
      id
      startsAt
      endsAt
      reason
      scheduleId
    }
  }
`);

const AppointmentQuery = graphql(`
  query Appointment($id: ID!) {
    getAppointment(id: $id) {
      id
      startsAt
      endsAt
      places
      placesTaken
      status
      version
      seriesId
      serviceId
      online
      videoUrl
      service {
        name
      }
      allocations(sort: [{ field: ID, order: ASC }]) {
        active
        schedule {
          id
          kind
          name
          manageable
          practitioner {
            name {
              given
              family
              text
            }
          }
        }
      }
      attendees(sort: [{ field: ID, order: ASC }]) {
        id
        status
        version
        patient {
          id
          personId
          person {
            name {
              given
              family
              text
            }
          }
        }
      }
    }
  }
`);

const PatientAppointmentsQuery = graphql(`
  query PatientAppointments($patientId: ID!) {
    listPatientAttendances(patientId: $patientId) {
      id
      status
      appointmentId
      appointment {
        startsAt
        endsAt
        status
        service {
          name
        }
        allocations(sort: [{ field: ID, order: ASC }]) {
          active
          schedule {
            kind
            practitioner {
              name {
                given
                family
                text
              }
            }
          }
        }
      }
    }
  }
`);

const FreeTimesQuery = graphql(`
  query FreeTimes(
    $serviceId: ID
    $appointmentId: ID
    $scheduleId: ID
    $staffId: ID
    $from: Date!
    $to: Date!
  ) {
    freeTimes(
      serviceId: $serviceId
      appointmentId: $appointmentId
      scheduleId: $scheduleId
      staffId: $staffId
      from: $from
      to: $to
    ) {
      startsAt
    }
  }
`);

const PreviewSeriesQuery = graphql(`
  query PreviewSeries(
    $serviceId: ID!
    $scheduleId: ID
    $startsAt: DateTime!
    $intervalWeeks: Int!
    $occurrences: Int!
  ) {
    previewSeries(
      serviceId: $serviceId
      scheduleId: $scheduleId
      startsAt: $startsAt
      intervalWeeks: $intervalWeeks
      occurrences: $occurrences
    ) {
      date
      startsAt
      status
      staffId
    }
  }
`);

const SearchPersonsQuery = graphql(`
  query SearchPersonsToBook($search: String) {
    listPersons(
      first: 20
      search: $search
      patientsOnly: true
      sort: [{ field: GIVEN_NAME_SORT_KEY, order: ASC }]
    ) {
      results {
        id
        name {
          given
          family
          text
        }
      }
    }
  }
`);

const PatientsOfPersonsQuery = graphql(`
  query PatientsOfPersons($personIds: [ID!]!) {
    listPatients(first: 20, filter: { personId: { in: $personIds } }) {
      results {
        id
        personId
      }
    }
  }
`);

// ─── Mutations ───────────────────────────────────────────────────────

const BookAppointmentMutation = graphql(`
  mutation BookAppointment($input: BookAppointmentInput!) {
    bookAppointment(input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const BookSeriesMutation = graphql(`
  mutation BookAppointmentSeries($input: BookAppointmentSeriesInput!) {
    bookAppointmentSeries(input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const MoveAppointmentMutation = graphql(`
  mutation MoveAppointment($id: ID!, $input: MoveAppointmentInput!) {
    moveAppointment(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const CancelAppointmentMutation = graphql(`
  mutation CancelAppointment($id: ID!, $input: CancelAppointmentInput!) {
    cancelAppointment(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const AddAttendeeMutation = graphql(`
  mutation AddAttendee($input: AddAttendeeInput!) {
    addAttendee(input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const MarkAttendeeMutation = graphql(`
  mutation MarkAttendee($id: ID!, $input: MarkAttendeeInput!) {
    markAttendee(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const CancelAttendeeMutation = graphql(`
  mutation CancelAttendee($id: ID!, $input: CancelAttendeeInput!) {
    cancelAttendee(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const CreateServiceMutation = graphql(`
  mutation CreateService($input: CreateServiceInput!) {
    createService(input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const UpdateServiceMutation = graphql(`
  mutation UpdateService($id: ID!, $input: UpdateServiceInput!) {
    updateService(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const DeleteServiceMutation = graphql(`
  mutation DeleteService($id: ID!) {
    deleteService(id: $id) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const CreateScheduleMutation = graphql(`
  mutation CreateSchedule($input: CreateScheduleInput!) {
    createSchedule(input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const UpdateScheduleMutation = graphql(`
  mutation UpdateSchedule($id: ID!, $input: UpdateScheduleInput!) {
    updateSchedule(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const DeleteScheduleMutation = graphql(`
  mutation DeleteSchedule($id: ID!) {
    deleteSchedule(id: $id) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const SetWorkingHoursMutation = graphql(`
  mutation SetWorkingHours($id: ID!, $input: SetWorkingHoursInput!) {
    setWorkingHours(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const CreateClosureMutation = graphql(`
  mutation CreateClosure($input: CreateClosureInput!) {
    createClosure(input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const DeleteClosureMutation = graphql(`
  mutation DeleteClosure($id: ID!) {
    deleteClosure(id: $id) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

// ─── Types ───────────────────────────────────────────────────────────

export type SchedulingSetup = {
  services: ResultOf<typeof SchedulingSetupQuery>["listServices"];
  schedules: ResultOf<typeof SchedulingSetupQuery>["listSchedules"];
};
export type Service = SchedulingSetup["services"][number];
export type Schedule = SchedulingSetup["schedules"][number];
export type WorkingHours = Schedule["workingHours"][number];
export type CalendarEntry = ResultOf<typeof CalendarQuery>["listCalendar"][number];
export type Closure = ResultOf<typeof CalendarQuery>["listClosures"][number];
export type AppointmentDetails = NonNullable<ResultOf<typeof AppointmentQuery>["getAppointment"]>;
export type Attendee = AppointmentDetails["attendees"][number];
export type PatientAppointment = ResultOf<
  typeof PatientAppointmentsQuery
>["listPatientAttendances"][number];
export type FreeTimesParams = VariablesOf<typeof FreeTimesQuery>;
export type SeriesParams = VariablesOf<typeof PreviewSeriesQuery>;
export type SeriesOccurrence = ResultOf<typeof PreviewSeriesQuery>["previewSeries"][number];
export type ServiceInput = VariablesOf<typeof CreateServiceMutation>["input"];
export type ClosureInput = VariablesOf<typeof CreateClosureMutation>["input"];
export type BookingInput = VariablesOf<typeof BookAppointmentMutation>["input"];
export type SeriesInput = VariablesOf<typeof BookSeriesMutation>["input"];
export type AttendeeStatus = Attendee["status"];
export type SeriesScope = NonNullable<
  VariablesOf<typeof MoveAppointmentMutation>["input"]["scope"]
>;

/** A patient who can be booked. */
export interface PatientOption {
  id: string;
  name: string;
}

// ─── Functions ───────────────────────────────────────────────────────

export async function fetchSchedulingSetup(organizationId: string): Promise<SchedulingSetup> {
  const data = await requestGraphql({ document: SchedulingSetupQuery, organizationId });
  return { services: data.listServices, schedules: data.listSchedules };
}

export async function fetchCalendar(organizationId: string, from: string, to: string) {
  const data = await requestGraphql({
    document: CalendarQuery,
    variables: { from, to },
    organizationId,
  });
  return { entries: data.listCalendar, closures: data.listClosures };
}

export async function fetchOrphanedAppointments(organizationId: string) {
  const data = await requestGraphql({ document: OrphanedAppointmentsQuery, organizationId });
  return data.listOrphanedAllocations;
}

export async function fetchClosures(organizationId: string): Promise<Closure[]> {
  const data = await requestGraphql({
    document: ClosuresQuery,
    variables: { from: new Date().toISOString() },
    organizationId,
  });
  return data.listClosures;
}

export async function fetchAppointment(organizationId: string, id: string) {
  const data = await requestGraphql({
    document: AppointmentQuery,
    variables: { id },
    organizationId,
  });
  return data.getAppointment ?? null;
}

export async function fetchPatientAppointments(organizationId: string, patientId: string) {
  const data = await requestGraphql({
    document: PatientAppointmentsQuery,
    variables: { patientId },
    organizationId,
  });
  return data.listPatientAttendances;
}

export async function fetchFreeTimes(organizationId: string, variables: FreeTimesParams) {
  const data = await requestGraphql({ document: FreeTimesQuery, variables, organizationId });
  return data.freeTimes.map((time) => time.startsAt);
}

export async function fetchSeriesPreview(organizationId: string, variables: SeriesParams) {
  const data = await requestGraphql({ document: PreviewSeriesQuery, variables, organizationId });
  return data.previewSeries;
}

/** The first 20 patients whose name matches. */
export async function searchPatients(
  organizationId: string,
  search: string,
): Promise<PatientOption[]> {
  const persons = await requestGraphql({
    document: SearchPersonsQuery,
    variables: { search: search || null },
    organizationId,
  });
  const people = persons.listPersons?.results ?? [];
  if (people.length === 0) {
    return [];
  }

  const patients = await requestGraphql({
    document: PatientsOfPersonsQuery,
    variables: { personIds: people.map((person) => person.id) },
    organizationId,
  });
  const patientIds = new Map(
    patients.listPatients?.results?.map((patient) => [patient.personId, patient.id]),
  );
  return people.flatMap((person) => {
    const id = patientIds.get(person.id);
    return id ? [{ id, name: formatPersonName(person.name) }] : [];
  });
}

export async function bookAppointment(organizationId: string, input: BookingInput) {
  const data = await requestGraphql({
    document: BookAppointmentMutation,
    variables: { input },
    organizationId,
  });
  return unwrapMutationResult(data.bookAppointment, "Could not book the appointment.");
}

export async function bookSeries(organizationId: string, input: SeriesInput) {
  const data = await requestGraphql({
    document: BookSeriesMutation,
    variables: { input },
    organizationId,
  });
  return unwrapMutationResult(data.bookAppointmentSeries, "Could not book the appointments.");
}

export async function moveAppointment(
  organizationId: string,
  id: string,
  input: VariablesOf<typeof MoveAppointmentMutation>["input"],
) {
  const data = await requestGraphql({
    document: MoveAppointmentMutation,
    variables: { id, input },
    organizationId,
  });
  return unwrapMutationResult(data.moveAppointment, "Could not move the appointment.");
}

export async function cancelAppointment(
  organizationId: string,
  id: string,
  input: VariablesOf<typeof CancelAppointmentMutation>["input"],
) {
  const data = await requestGraphql({
    document: CancelAppointmentMutation,
    variables: { id, input },
    organizationId,
  });
  return unwrapMutationResult(data.cancelAppointment, "Could not cancel the appointment.");
}

export async function addAttendee(
  organizationId: string,
  input: VariablesOf<typeof AddAttendeeMutation>["input"],
) {
  const data = await requestGraphql({
    document: AddAttendeeMutation,
    variables: { input },
    organizationId,
  });
  return unwrapMutationResult(data.addAttendee, "Could not add the attendee.");
}

export async function markAttendee(
  organizationId: string,
  attendee: Attendee,
  status: AttendeeStatus,
) {
  const data = await requestGraphql({
    document: MarkAttendeeMutation,
    variables: { id: attendee.id, input: { status, version: attendee.version } },
    organizationId,
  });
  return unwrapMutationResult(data.markAttendee, "Could not update the attendee.");
}

export async function cancelAttendee(organizationId: string, attendee: Attendee) {
  const data = await requestGraphql({
    document: CancelAttendeeMutation,
    variables: { id: attendee.id, input: { version: attendee.version } },
    organizationId,
  });
  return unwrapMutationResult(data.cancelAttendee, "Could not remove the attendee.");
}

/** Creates a service, or updates it when `id` is given. */
export async function saveService(organizationId: string, id: string | null, input: ServiceInput) {
  if (id) {
    const updated = await requestGraphql({
      document: UpdateServiceMutation,
      variables: { id, input },
      organizationId,
    });
    return unwrapMutationResult(updated.updateService, "Could not save the service.");
  }
  const created = await requestGraphql({
    document: CreateServiceMutation,
    variables: { input },
    organizationId,
  });
  return unwrapMutationResult(created.createService, "Could not save the service.");
}

export async function deleteService(organizationId: string, id: string) {
  const data = await requestGraphql({
    document: DeleteServiceMutation,
    variables: { id },
    organizationId,
  });
  return unwrapMutationResult(data.deleteService, "Could not delete the service.");
}

export async function createResource(
  organizationId: string,
  input: { kind: "ROOM" | "EQUIPMENT"; name: string },
) {
  const data = await requestGraphql({
    document: CreateScheduleMutation,
    variables: { input },
    organizationId,
  });
  return unwrapMutationResult(data.createSchedule, "Could not save the room or equipment.");
}

export async function renameResource(organizationId: string, id: string, name: string) {
  const data = await requestGraphql({
    document: UpdateScheduleMutation,
    variables: { id, input: { name } },
    organizationId,
  });
  return unwrapMutationResult(data.updateSchedule, "Could not save the room or equipment.");
}

export async function deleteResource(organizationId: string, id: string) {
  const data = await requestGraphql({
    document: DeleteScheduleMutation,
    variables: { id },
    organizationId,
  });
  return unwrapMutationResult(data.deleteSchedule, "Could not delete the room or equipment.");
}

export async function setWorkingHours(
  organizationId: string,
  id: string,
  workingHours: WorkingHours[],
) {
  const data = await requestGraphql({
    document: SetWorkingHoursMutation,
    variables: { id, input: { workingHours } },
    organizationId,
  });
  return unwrapMutationResult(data.setWorkingHours, "Could not save the weekly hours.");
}

export async function createClosure(organizationId: string, input: ClosureInput) {
  const data = await requestGraphql({
    document: CreateClosureMutation,
    variables: { input },
    organizationId,
  });
  return unwrapMutationResult(data.createClosure, "Could not save the closure.");
}

export async function deleteClosure(organizationId: string, id: string) {
  const data = await requestGraphql({
    document: DeleteClosureMutation,
    variables: { id },
    organizationId,
  });
  return unwrapMutationResult(data.deleteClosure, "Could not delete the closure.");
}
