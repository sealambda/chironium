import { graphql, type ResultOf, type VariablesOf } from "@/graphql";
import { requestGraphql } from "@/shared/api/graphql";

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
        online
        allocations {
          active
          schedule {
            kind
            name
          }
        }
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

const UpcomingQuery = graphql(`
  query UpcomingVisits($from: DateTime!, $filter: AllocationFilterInput!) {
    listCalendar(
      from: $from
      to: "9999-12-31T00:00:00Z"
      filter: $filter
      sort: [{ field: STARTS_AT, order: ASC }]
    ) {
      appointmentId
      schedule {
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
      appointment {
        version
        startsAt
        places
        placesTaken
        attendees {
          status
          patient {
            id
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
  }
`);

export type VisitFilter = VariablesOf<typeof UpcomingQuery>["filter"];
export async function upcomingVisits(organizationId: string, filter: VisitFilter, from: string) {
  const { listCalendar } = await requestGraphql({
    document: UpcomingQuery,
    variables: { from, filter },
    organizationId,
  });
  return listCalendar;
}

const OrphanedAppointmentsQuery = graphql(`
  query OrphanedAppointments {
    listOrphanedAllocations(sort: [{ field: STARTS_AT, order: ASC }]) {
      id
      startsAt
      appointmentId
      appointment {
        startsAt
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

export type CalendarEntry = ResultOf<typeof CalendarQuery>["listCalendar"][number];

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
