import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";

import type { AllergyIntoleranceItem } from "@/features/patients/api/allergy-intolerance-api";
import type { AnthropometricSnapshot } from "@/features/patients/api/anthropometry-api";
import type { ConditionItem } from "@/features/patients/api/condition-api";
import type { FoodPreferenceHistoryItem } from "@/features/patients/api/food-preferences-api";
import type { GoalRecord } from "@/features/patients/api/goals-api";
import type { MedicationRequestItem } from "@/features/patients/api/medication-requests-api";
import type { MedicationItem } from "@/features/patients/api/medications-api";
import type { NutritionPlanRecord } from "@/features/patients/api/nutrition-plans-api";
import type {
  MenstrualCycleEntry,
  ObservationsPage,
} from "@/features/patients/api/observations-api";
import { personQueryKeys } from "@/features/patients/api/person-query-keys";
import type { FeedDateGroup, FeedEventKind } from "@/features/patients/types/activity-feed";
import {
  buildActivityFeedEvents,
  groupFeedEventsByDate,
} from "@/features/patients/utils/activity-feed-normalizers";
import { fetchResponsesByPatient } from "@/features/questionnaires/api/questionnaire-responses-api";
import { fetchTasksForPatient } from "@/features/tasks/api/tasks-api";
import { useOrg } from "@/shared/session/use-org";
import type { SubscriptionRecord } from "@/shared/types/subscriptions";
import { patientResponsesQueryKey } from "@/shared/utils/query-keys";

const INITIAL_COUNT = 15;

interface UseActivityFeedParams {
  personId: string;
  patientId: string | null;
  organizationId: string;
  goals: GoalRecord[];
  subscriptions: SubscriptionRecord[];
  conditions: ConditionItem[];
  allergyIntolerances: AllergyIntoleranceItem[];
  medications: MedicationItem[];
  medicationRequests: MedicationRequestItem[];
  anthropometry: AnthropometricSnapshot[];
  foodPreferences: FoodPreferenceHistoryItem[];
  observations: ObservationsPage;
  menstrualCycles: MenstrualCycleEntry[];
  nutritionPlans: NutritionPlanRecord[];
  activeFilter: FeedEventKind | "all";
  personName?: string | null;
  enabled?: boolean;
}

interface UseActivityFeedResult {
  groups: FeedDateGroup[];
  isLoading: boolean;
  isError: boolean;
  hasMore: boolean;
  showMore: () => void;
}

export function useActivityFeed({
  personId,
  patientId,
  organizationId,
  goals,
  subscriptions,
  conditions,
  allergyIntolerances,
  medications,
  medicationRequests,
  anthropometry,
  foodPreferences,
  observations,
  menstrualCycles,
  nutritionPlans,
  activeFilter,
  personName,
  enabled = true,
}: UseActivityFeedParams): UseActivityFeedResult {
  const timeZone = useOrg().selectedOrg?.timezone;
  const [visibleCount, setVisibleCount] = useState(INITIAL_COUNT);
  const showMore = useCallback(() => setVisibleCount((count) => count + INITIAL_COUNT), []);

  const fetchEnabled = enabled && Boolean(personId && organizationId && patientId);

  const tasksQuery = useQuery({
    queryKey: personQueryKeys.patientTasks(personId, organizationId, patientId ?? ""),
    queryFn: () => fetchTasksForPatient(patientId ?? "", organizationId),
    enabled: fetchEnabled,
  });

  // Questionnaire responses are fetched here rather than passed in: the feed is their only
  // reader now that the standalone responses card is gone.
  const responsesQuery = useQuery({
    queryKey: patientResponsesQueryKey(organizationId, patientId ?? ""),
    queryFn: () => fetchResponsesByPatient(patientId ?? "", organizationId),
    enabled: fetchEnabled,
  });

  const allEvents = useMemo(
    () =>
      buildActivityFeedEvents({
        observations,
        tasks: tasksQuery.data,
        goals,
        subscriptions,
        anthropometry,
        conditions,
        allergyIntolerances,
        medications,
        prescriptions: medicationRequests,
        foodPreferences,
        menstrualCycles,
        nutritionPlans,
        questionnaireResponses: responsesQuery.data,
        activeFilter,
        personName,
        timeZone,
      }),
    [
      observations,
      tasksQuery.data,
      goals,
      subscriptions,
      anthropometry,
      conditions,
      allergyIntolerances,
      medications,
      medicationRequests,
      foodPreferences,
      menstrualCycles,
      nutritionPlans,
      responsesQuery.data,
      activeFilter,
      personName,
      timeZone,
    ],
  );

  const allGroups = useMemo(
    () => groupFeedEventsByDate(allEvents, timeZone),
    [allEvents, timeZone],
  );

  const visibleGroups = useMemo<FeedDateGroup[]>(() => {
    let remaining = visibleCount;
    const result: FeedDateGroup[] = [];

    for (const group of allGroups) {
      if (remaining <= 0) {
        break;
      }
      const slicedEvents = group.events.slice(0, remaining);
      remaining -= slicedEvents.length;
      result.push({ ...group, events: slicedEvents });
    }

    return result;
  }, [allGroups, visibleCount]);

  const totalEvents = allEvents.length;
  const shownEvents = visibleGroups.reduce((sum, g) => sum + g.events.length, 0);

  return {
    groups: visibleGroups,
    isLoading: tasksQuery.isLoading || responsesQuery.isLoading,
    isError: tasksQuery.isError || responsesQuery.isError,
    hasMore: shownEvents < totalEvents,
    showMore,
  };
}
