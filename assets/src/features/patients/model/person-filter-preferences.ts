const PERSON_FILTER_PREFERENCE_KEY = "chironium_patient_assignment_filter";

interface StoredPractitionerFilter {
  kind: "practitioner";
  id: string;
  name: string;
}

interface StoredUnassignedFilter {
  kind: "unassigned";
}

type StoredAssignmentFilter = StoredPractitionerFilter | StoredUnassignedFilter | null;

export interface PatientListFilters {
  assignment: StoredAssignmentFilter;
  hideFinishedPlans: boolean;
}

export const DEFAULT_PATIENT_LIST_FILTERS: PatientListFilters = {
  assignment: null,
  hideFinishedPlans: false,
};

export function hasPatientListFilters(filters: PatientListFilters): boolean {
  return filters.assignment !== null || filters.hideFinishedPlans;
}

function getPersonFilterPreferenceKey(orgId: string): string {
  return `${PERSON_FILTER_PREFERENCE_KEY}_${orgId}`;
}

function parseAssignmentFilter(value: unknown): StoredAssignmentFilter {
  if (value === null) {
    return null;
  }

  if (typeof value !== "object" || value === null) {
    return null;
  }

  if ("kind" in value && value.kind === "unassigned") {
    return { kind: "unassigned" };
  }

  if (
    "kind" in value &&
    value.kind === "practitioner" &&
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string"
  ) {
    return {
      kind: "practitioner",
      id: value.id,
      name: value.name,
    };
  }

  return null;
}

export function getStoredPatientListFilters(orgId: string): PatientListFilters {
  try {
    const key = getPersonFilterPreferenceKey(orgId);
    const stored = localStorage.getItem(key);
    if (!stored) {
      return DEFAULT_PATIENT_LIST_FILTERS;
    }

    const parsed: unknown = JSON.parse(stored);

    if (parsed === null) {
      return DEFAULT_PATIENT_LIST_FILTERS;
    }

    if (typeof parsed === "object" && parsed !== null && "hideFinishedPlans" in parsed) {
      return {
        assignment: parseAssignmentFilter("assignment" in parsed ? parsed.assignment : null),
        hideFinishedPlans: Boolean(parsed.hideFinishedPlans),
      };
    }

    return {
      assignment: parseAssignmentFilter(parsed),
      hideFinishedPlans: false,
    };
  } catch {
    return DEFAULT_PATIENT_LIST_FILTERS;
  }
}

export function storePatientListFilters(orgId: string, filters: PatientListFilters): void {
  try {
    const key = getPersonFilterPreferenceKey(orgId);
    if (!filters.assignment && !filters.hideFinishedPlans) {
      localStorage.removeItem(key);
      return;
    }

    localStorage.setItem(key, JSON.stringify(filters));
  } catch {
    // localStorage not available.
  }
}
