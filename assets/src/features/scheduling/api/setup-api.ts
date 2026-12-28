import { graphql, type ResultOf } from "@/graphql";
import { requestGraphql } from "@/shared/api/graphql";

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
      workingHours(
        sort: [{ field: WEEKDAY, order: ASC }, { field: STARTS_AT, order: ASC }]
      ) {
        weekday
        startsAt
        endsAt
      }
    }
  }
`);

export type SchedulingSetup = {
  services: ResultOf<typeof SchedulingSetupQuery>["listServices"];
  schedules: ResultOf<typeof SchedulingSetupQuery>["listSchedules"];
};
export type Service = SchedulingSetup["services"][number];
export type Schedule = SchedulingSetup["schedules"][number];
export type WorkingHours = Schedule["workingHours"][number];

export async function fetchSchedulingSetup(organizationId: string): Promise<SchedulingSetup> {
  const data = await requestGraphql({ document: SchedulingSetupQuery, organizationId });
  return { services: data.listServices, schedules: data.listSchedules };
}
