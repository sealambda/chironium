import { graphql, type ResultOf, type VariablesOf } from "@/graphql";
import { requestGraphql } from "@/shared/api/graphql";

const CalendarTimesQuery = graphql(`
  query CalendarTimes($scheduleIds: [ID!]!, $from: Date!) {
    calendarTimes(scheduleIds: $scheduleIds, from: $from) {
      scheduleId
      serviceId
      times
    }
  }
`);

export async function fetchCalendarTimes(
  organizationId: string,
  variables: VariablesOf<typeof CalendarTimesQuery>,
) {
  const data = await requestGraphql({ document: CalendarTimesQuery, organizationId, variables });
  return data.calendarTimes;
}

const FreeTimesQuery = graphql(`
  query FreeTimes($serviceId: ID, $appointmentId: ID, $scheduleId: ID, $staffId: ID, $from: Date!, $to: Date!) {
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
  query PreviewSeries($serviceId: ID!, $scheduleId: ID, $startsAt: DateTime!, $intervalWeeks: Int!, $occurrences: Int!) {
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

export type FreeTimesParams = VariablesOf<typeof FreeTimesQuery>;
export type SeriesParams = VariablesOf<typeof PreviewSeriesQuery>;
export type SeriesOccurrence = ResultOf<typeof PreviewSeriesQuery>["previewSeries"][number];

export async function fetchFreeTimes(organizationId: string, variables: FreeTimesParams) {
  const data = await requestGraphql({ document: FreeTimesQuery, variables, organizationId });
  return data.freeTimes.map((time) => time.startsAt);
}

export async function fetchSeriesPreview(organizationId: string, variables: SeriesParams) {
  const data = await requestGraphql({ document: PreviewSeriesQuery, variables, organizationId });
  return data.previewSeries;
}
