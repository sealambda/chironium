import type { PersonListSortOption } from "@/features/customers/api/persons-api";
import type { CustomerListFilters } from "@/features/customers/model/person-filter-preferences";

/** Accessible organizations list (org picker / store). */
export const ORG_QUERY_KEY = ["orgs", "accessible"] as const;

/** Current user profile. */
export const USER_QUERY_KEY = ["user", "current"] as const;

/** Prefix for `fetchOrganizationSettings`; append `organizationId`. */
const ORG_SETTINGS_QUERY_KEY = ["org", "settings"] as const;

export function orgSettingsQueryKey(organizationId: string) {
  return [...ORG_SETTINGS_QUERY_KEY, organizationId] as const;
}

/** Subscription plans for an organization (org billing + onboarding plan pickers). */
export function subscriptionPlansQueryKey(organizationId: string) {
  return ["subscription-plans", organizationId] as const;
}

/** Practitioners list for bulk customer reassignment. */
export function practitionersBulkReassignQueryKey(organizationId: string) {
  return ["practitioners", organizationId, "bulk-reassign"] as const;
}

export function tasksListQueryKey(organizationId: string) {
  return ["tasks", "list", organizationId] as const;
}

/** Questionnaire library (definitions) and a single definition for the builder. */
export const questionnairesQueryKeys = {
  list(organizationId: string) {
    return ["questionnaires", "list", organizationId] as const;
  },
  detail(organizationId: string, id: string) {
    return ["questionnaires", "detail", organizationId, id] as const;
  },
};

/** A patient's questionnaire responses (patient detail history). */
export function patientResponsesQueryKey(organizationId: string, patientId: string) {
  return ["questionnaire-responses", organizationId, patientId] as const;
}

/** Customers list and related org-scoped customer caches. */
export const customersQueryKeys = {
  persons(
    organizationId: string,
    sortOption: PersonListSortOption,
    filters: CustomerListFilters,
    search: string,
  ) {
    return ["customers", "persons", organizationId, sortOption, filters, search] as const;
  },
  /** Unfiltered person total for the org. */
  personsCount(organizationId: string) {
    return ["customers", "persons", organizationId, "count"] as const;
  },
  /** Every persons query for the org: all pages, filters and the total. */
  personsPrefix(organizationId: string) {
    return ["customers", "persons", organizationId] as const;
  },
};

/**
 * Person-scoped TanStack Query keys. Use `*Scope` helpers for invalidation when
 * the active query may include `organizationId` (prefix match).
 */
export const personQueryKeys = {
  root(personId: string) {
    return ["person", personId] as const;
  },
  patientDetail(personId: string, organizationId: string) {
    return ["person", personId, "patient-detail", organizationId] as const;
  },
  patientDetailScope(personId: string) {
    return ["person", personId, "patient-detail"] as const;
  },
  subscriptions(personId: string, organizationId: string) {
    return ["person", personId, "subscriptions", organizationId] as const;
  },
  reviewTasks(personId: string, organizationId: string, patientId: string) {
    return ["person", personId, "review-tasks", organizationId, patientId] as const;
  },
  reviewTasksScope(personId: string) {
    return ["person", personId, "review-tasks"] as const;
  },
  patientTasks(personId: string, organizationId: string, patientId: string) {
    return ["person", personId, "patient-tasks", organizationId, patientId] as const;
  },
  patientTasksScope(personId: string) {
    return ["person", personId, "patient-tasks"] as const;
  },
};
