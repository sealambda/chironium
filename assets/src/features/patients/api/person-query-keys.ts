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
