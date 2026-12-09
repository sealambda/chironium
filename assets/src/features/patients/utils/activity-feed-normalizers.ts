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
import type { FeedDateGroup, FeedEvent, FeedFilter } from "@/features/patients/types/activity-feed";
import { matchesFeedFilter } from "@/features/patients/types/activity-feed";
import {
  normalizeAllergyIntolerances,
  normalizeAnthropometry,
  normalizeConditions,
  normalizeFoodPreferences,
  normalizeGoals,
  normalizeMedications,
  normalizeMenstrualCycles,
  normalizeNutritionPlans,
  normalizeObservations,
  normalizePrescriptions,
  normalizeQuestionnaireResponses,
  normalizeTasks,
} from "@/features/patients/utils/activity-feed-clinical-normalizers";
import {
  formatDayLabelFromIso,
  toIsoDateString,
} from "@/features/patients/utils/activity-feed-dates";
import { normalizeSubscriptions } from "@/features/patients/utils/activity-feed-subscription-normalizers";
import type { QuestionnaireResponseRecord } from "@/features/questionnaires/api/questionnaire-responses-api";
import type { PatientTask } from "@/features/tasks/api/tasks-api";
import type { SubscriptionRecord } from "@/shared/types/subscriptions";
import { todayDateInput } from "@/shared/utils/date-time-input";

interface BuildActivityFeedEventsInput {
  observations: ObservationsPage | undefined;
  tasks: PatientTask[] | undefined;
  goals: GoalRecord[];
  subscriptions: SubscriptionRecord[];
  anthropometry: AnthropometricSnapshot[] | undefined;
  conditions: ConditionItem[];
  allergyIntolerances: AllergyIntoleranceItem[];
  medications: MedicationItem[];
  prescriptions: MedicationRequestItem[];
  foodPreferences: FoodPreferenceHistoryItem[] | undefined;
  menstrualCycles: MenstrualCycleEntry[] | undefined;
  nutritionPlans: NutritionPlanRecord[] | undefined;
  questionnaireResponses: QuestionnaireResponseRecord[] | undefined;
  activeFilter: FeedFilter;
  personName?: string | null;
  /** Reference time for statuses that depend on it, such as an expired link. */
  now?: Date;
  /** The organization's, which decides the day plan and goal dates fall on. */
  timeZone?: string;
}

export function buildActivityFeedEvents({
  observations,
  tasks,
  goals,
  subscriptions,
  anthropometry,
  conditions,
  allergyIntolerances,
  medications,
  prescriptions,
  foodPreferences,
  menstrualCycles,
  nutritionPlans,
  questionnaireResponses,
  activeFilter,
  personName,
  now = new Date(),
  timeZone,
}: BuildActivityFeedEventsInput): FeedEvent[] {
  const events = [
    ...normalizeObservations(observations, personName),
    ...normalizeTasks(tasks, personName, now),
    ...normalizeGoals(goals, personName, timeZone),
    ...normalizeSubscriptions(subscriptions, personName, timeZone),
    ...normalizeAnthropometry(anthropometry, personName),
    ...normalizeConditions(conditions, personName),
    ...normalizeAllergyIntolerances(allergyIntolerances, personName),
    ...normalizeMedications(medications, personName),
    ...normalizePrescriptions(prescriptions, personName),
    ...normalizeFoodPreferences(foodPreferences, personName),
    ...normalizeMenstrualCycles(menstrualCycles, personName),
    ...normalizeNutritionPlans(nutritionPlans, personName),
    ...normalizeQuestionnaireResponses(questionnaireResponses, personName),
  ];
  const filtered = events.filter((event) => matchesFeedFilter(event.kind, activeFilter));

  return filtered.sort((left, right) => right.date.localeCompare(left.date));
}

/** Groups events by their day in `timeZone`, the organization's. */
export function groupFeedEventsByDate(events: FeedEvent[], timeZone?: string): FeedDateGroup[] {
  const map = new Map<string, FeedDateGroup>();
  const todayDate = todayDateInput(timeZone);

  for (const event of events) {
    const isoDate = toIsoDateString(event.date, timeZone);
    const today = isoDate === todayDate;
    const group = map.get(isoDate);

    if (group) {
      group.events.push(event);
      continue;
    }

    map.set(isoDate, {
      isoDate,
      label: formatDayLabelFromIso(isoDate, timeZone),
      events: [event],
      isToday: today,
      isFuture: isoDate > todayDate,
    });
  }

  return Array.from(map.values()).sort((left, right) => right.isoDate.localeCompare(left.isoDate));
}
