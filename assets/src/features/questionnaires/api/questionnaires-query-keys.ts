/** Questionnaire library (definitions) and a single definition for the builder. */
export const questionnairesQueryKeys = {
  list(organizationId: string) {
    return ["questionnaires", "list", organizationId] as const;
  },
  detail(organizationId: string, id: string) {
    return ["questionnaires", "detail", organizationId, id] as const;
  },
};
