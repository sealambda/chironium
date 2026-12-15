/** Prefix for `fetchOrganizationSettings`; append `organizationId`. */
const ORG_SETTINGS_QUERY_KEY = ["org", "settings"] as const;

export function orgSettingsQueryKey(organizationId: string) {
  return [...ORG_SETTINGS_QUERY_KEY, organizationId] as const;
}
