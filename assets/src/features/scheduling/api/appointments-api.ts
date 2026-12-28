import { graphql, type ResultOf, type VariablesOf } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";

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
        online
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
    }
  }
`);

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

export type AppointmentDetails = NonNullable<ResultOf<typeof AppointmentQuery>["getAppointment"]>;
export type Attendee = AppointmentDetails["attendees"][number];
export type PatientAppointment = ResultOf<
  typeof PatientAppointmentsQuery
>["listPatientAttendances"][number];

export type BookingInput = VariablesOf<typeof BookAppointmentMutation>["input"];
export type SeriesInput = VariablesOf<typeof BookSeriesMutation>["input"];
export type AttendeeStatus = Attendee["status"];
export type SeriesScope = NonNullable<
  VariablesOf<typeof MoveAppointmentMutation>["input"]["scope"]
>;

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
