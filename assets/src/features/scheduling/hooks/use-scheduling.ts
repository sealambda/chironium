import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import {
  fetchAppointment,
  fetchPatientAppointments,
} from "@/features/scheduling/api/appointments-api";
import {
  type FreeTimesParams,
  fetchFreeTimes,
  fetchSeriesPreview,
  type SeriesParams,
} from "@/features/scheduling/api/availability-api";
import {
  fetchCalendar,
  fetchOrphanedAppointments,
  upcomingVisits,
  type VisitFilter,
} from "@/features/scheduling/api/calendar-api";
import { fetchClosures } from "@/features/scheduling/api/closures-api";
import { searchPatients } from "@/features/scheduling/api/patient-search-api";
import { fetchSchedulingSetup } from "@/features/scheduling/api/setup-api";
import { hasModule } from "@/shared/session/org-modules";
import { useOrg } from "@/shared/session/use-org";
import { schedulingQueryKey } from "@/shared/utils/query-keys";
import { schedulingErrorMessage } from "@/shared/utils/scheduling-errors";

// Clients book online at any time, so an open calendar keeps itself up to date.
export const REFRESH_MS = 60_000;

/** The selected organization. Scheduling screens only render once there is one. */
export function useSchedulingOrg() {
  const { selectedOrg } = useOrg();
  return {
    organizationId: selectedOrg?.id ?? "",
    timeZone: selectedOrg?.timezone ?? "UTC",
    enabled: hasModule(selectedOrg, "scheduling"),
  };
}

function useSchedulingKey() {
  const { organizationId, enabled } = useSchedulingOrg();
  return {
    organizationId,
    enabled,
    key: (...parts: unknown[]) => [...schedulingQueryKey(organizationId), ...parts],
  };
}

export function useSchedulingSetup() {
  const { organizationId, enabled, key } = useSchedulingKey();
  return useQuery({
    queryKey: key("setup"),
    queryFn: () => fetchSchedulingSetup(organizationId),
    enabled,
  });
}

export function useUpcoming(filter: VisitFilter | null, after?: string) {
  const { organizationId, enabled, key } = useSchedulingKey();
  const [now] = useState(() => `${new Date().toISOString().slice(0, 19)}Z`);
  const from = after ?? now;
  const criteria = {
    ...filter,
    appointment: {
      ...filter?.appointment,
      status: { eq: "BOOKED" as const },
      startsAt: { greaterThanOrEqual: from },
    },
  };
  return useQuery({
    queryKey: key("upcoming", criteria),
    queryFn: () => upcomingVisits(organizationId, criteria, from),
    enabled: enabled && Boolean(filter),
    staleTime: 0,
    retry: 1,
  });
}

export function useCalendar(from: string, to: string) {
  const { organizationId, enabled, key } = useSchedulingKey();
  return useQuery({
    queryKey: key("calendar", from, to),
    queryFn: () => fetchCalendar(organizationId, from, to),
    enabled,
    staleTime: 0,
    refetchInterval: REFRESH_MS,
  });
}

export function useOrphanedAppointments() {
  const { organizationId, enabled, key } = useSchedulingKey();
  return useQuery({
    queryKey: key("orphaned"),
    queryFn: () => fetchOrphanedAppointments(organizationId),
    enabled,
    staleTime: 0,
  });
}

export function useClosures() {
  const { organizationId, enabled, key } = useSchedulingKey();
  return useQuery({
    queryKey: key("closures"),
    queryFn: () => fetchClosures(organizationId),
    enabled,
  });
}

/**
 * One appointment, as it was when opened. It isn't refreshed in the background, so
 * the server can tell when someone else changed it in the meantime.
 */
export function useAppointment(id: string) {
  const { organizationId, enabled, key } = useSchedulingKey();
  return useQuery({
    queryKey: key("appointment", id),
    queryFn: () => fetchAppointment(organizationId, id),
    enabled,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function usePatientAppointments(patientId: string) {
  const { organizationId, enabled, key } = useSchedulingKey();
  return useQuery({
    queryKey: key("patient", patientId),
    queryFn: () => fetchPatientAppointments(organizationId, patientId),
    enabled,
    staleTime: 0,
  });
}

export function useFreeTimes(params: FreeTimesParams, enabled: boolean) {
  const { organizationId, key } = useSchedulingKey();
  return useQuery({
    queryKey: key("free-times", params),
    queryFn: () => fetchFreeTimes(organizationId, params),
    refetchInterval: REFRESH_MS,
    enabled,
    staleTime: 0,
  });
}

export function useSeriesPreview(params: SeriesParams) {
  const { organizationId, key } = useSchedulingKey();
  return useQuery({
    queryKey: key("series", params),
    queryFn: () => fetchSeriesPreview(organizationId, params),
    staleTime: 0,
  });
}

export function usePatientSearch(search: string) {
  const { organizationId, key } = useSchedulingKey();
  return useQuery({
    queryKey: key("patients", search),
    queryFn: () => searchPatients(organizationId, search),
    retry: 1,
  });
}

/**
 * Runs a change, then refreshes everything about scheduling. A conflict refreshes
 * too, so the screen shows what is there now next to the explanation.
 */
export function useSchedulingAction() {
  const { organizationId } = useSchedulingOrg();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { mutateAsync, isPending } = useMutation({
    mutationFn: (action: (organizationId: string) => Promise<unknown>) => action(organizationId),
    retry: false,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: schedulingQueryKey(organizationId) }),
  });

  /** Resolves to whether the change was made. */
  const run = async (
    action: (organizationId: string) => Promise<unknown>,
    successMessage: string,
  ): Promise<boolean> => {
    setError(null);
    try {
      await mutateAsync(action);
      toast.success(successMessage);
      return true;
    } catch (cause) {
      setError(schedulingErrorMessage(cause));
      return false;
    }
  };

  return { run, error, busy: isPending };
}
