/** Accessible organizations list (org picker / store). */
export const ORG_QUERY_KEY = ["orgs", "accessible"] as const;

/** Current user profile. */
export const USER_QUERY_KEY = ["user", "current"] as const;

/** Subscription plans for an organization (org billing + onboarding plan pickers). */
export function subscriptionPlansQueryKey(organizationId: string) {
  return ["subscription-plans", organizationId] as const;
}

/** Practitioners list for bulk patient reassignment. */
export function practitionersBulkReassignQueryKey(organizationId: string) {
  return ["practitioners", organizationId, "bulk-reassign"] as const;
}

export function tasksListQueryKey(organizationId: string) {
  return ["tasks", "list", organizationId] as const;
}

/** Everything about scheduling in an organization: a booking can change any of it. */
export function schedulingQueryKey(organizationId: string) {
  return ["scheduling", organizationId] as const;
}

/** A patient's questionnaire responses (patient detail history). */
export function patientResponsesQueryKey(organizationId: string, patientId: string) {
  return ["questionnaire-responses", organizationId, patientId] as const;
}

/** Patients list and related org-scoped patient caches. */
export const patientsQueryKeys = {
  /** Unfiltered person total for the org. */
  personsCount(organizationId: string) {
    return ["patients", "persons", organizationId, "count"] as const;
  },
  /** Persons assigned to any of the given practitioners. */
  personsAssignedCount(organizationId: string, practitionerIds: readonly string[]) {
    return ["patients", "persons", organizationId, "assigned-count", practitionerIds] as const;
  },
  /** Every persons query for the org: all pages, filters and the total. */
  personsPrefix(organizationId: string) {
    return ["patients", "persons", organizationId] as const;
  },
};
