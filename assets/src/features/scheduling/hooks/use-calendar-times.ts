import { useQuery } from "@tanstack/react-query";

import { fetchCalendarTimes } from "@/features/scheduling/api/availability-api";
import type { Schedule } from "@/features/scheduling/api/setup-api";
import { calendarOpenings } from "@/features/scheduling/model/calendar-openings";
import { schedulingQueryKey } from "@/shared/utils/query-keys";

import { REFRESH_MS, useSchedulingOrg } from "./use-scheduling";

export function useCalendarTimes(schedules: Schedule[], from: string) {
  const { organizationId, timeZone, enabled } = useSchedulingOrg();
  // A week view repeats the same schedule in seven columns.
  const scheduleIds = [...new Set(schedules.filter((s) => s.manageable).map((s) => s.id))].sort(
    (a, b) => a.localeCompare(b),
  );
  const params = { scheduleIds, from };
  const query = useQuery({
    queryKey: [...schedulingQueryKey(organizationId), "calendar-times", params],
    queryFn: () => fetchCalendarTimes(organizationId, params),
    enabled: enabled && scheduleIds.length > 0,
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS / 2,
    retry: 1,
  });

  return {
    byDay: calendarOpenings(query.isSuccess ? query.data : [], timeZone, Date.now()),
    loading: query.isLoading,
    failed: query.isError,
    retry: () => void query.refetch(),
  };
}
