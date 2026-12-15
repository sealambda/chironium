import { create } from "zustand";
import { devtools } from "zustand/middleware";

import { queryClient } from "@/shared/api/query-client";
import { ORG_QUERY_KEY } from "@/shared/utils/query-keys";

import { getStoredPreference, storePreference } from "./org-preferences";
import { fetchAccessibleOrganizations, type OrganizationRecord } from "./organizations-api";

type OrgStoreState = {
  selectedOrg: OrganizationRecord | null;
  availableOrgs: OrganizationRecord[];
  loading: boolean;
  error: Error | null;
  setFromQuery: (payload: {
    availableOrgs: OrganizationRecord[];
    loading: boolean;
    error: Error | null;
  }) => void;
  selectOrg: (orgId: string) => Promise<void>;
  refreshOrgs: () => Promise<OrganizationRecord[]>;
};

// The list changes when the user creates, joins or loses an organization, so the store
// asks the server each time; a cached copy can be minutes old.
async function fetchFreshOrganizations(): Promise<OrganizationRecord[]> {
  // A request already under way may have started before the change, so drop it, don't reuse it.
  await queryClient.cancelQueries({ queryKey: ORG_QUERY_KEY });
  return queryClient.fetchQuery({
    queryKey: ORG_QUERY_KEY,
    queryFn: fetchAccessibleOrganizations,
    staleTime: 0,
  });
}

function resolveSelectedOrg(
  current: OrganizationRecord | null,
  availableOrgs: OrganizationRecord[],
): OrganizationRecord | null {
  if (availableOrgs.length === 0) {
    return null;
  }

  // Take the refreshed record so settings changes, such as the timezone, reach the store.
  const refreshed = current && availableOrgs.find((org) => org.id === current.id);
  if (refreshed) {
    return refreshed;
  }

  // The stored preference can name an organization the user has since lost, such as a deleted demo.
  const preferred = availableOrgs.find((org) => org.id === getStoredPreference());
  return preferred ?? availableOrgs[0] ?? null;
}

export const useOrgStore = create<OrgStoreState>()(
  devtools(
    (set, get) => ({
      selectedOrg: null,
      availableOrgs: [],
      loading: true,
      error: null,
      setFromQuery: ({ availableOrgs, loading, error }) => {
        set(
          (state) => ({
            availableOrgs,
            loading,
            error,
            selectedOrg: resolveSelectedOrg(state.selectedOrg, availableOrgs),
          }),
          false,
          "orgs/sync",
        );
      },
      selectOrg: async (orgId: string) => {
        set({ error: null }, false, "orgs/selectOrg:start");
        let availableOrgs = get().availableOrgs;
        let org = availableOrgs.find((candidate) => candidate.id === orgId) ?? null;

        if (!org) {
          availableOrgs = await fetchFreshOrganizations();
          org = availableOrgs.find((candidate) => candidate.id === orgId) ?? null;
        }

        set(
          {
            availableOrgs,
            selectedOrg: resolveSelectedOrg(get().selectedOrg, availableOrgs),
          },
          false,
          "orgs/selectOrg:refresh",
        );

        if (!org) {
          const error = new Error("Organization not found");
          set({ error }, false, "orgs/selectOrg:error");
          throw error;
        }

        storePreference(orgId);
        set({ selectedOrg: org }, false, "orgs/selectOrg:success");
      },
      refreshOrgs: async () => {
        set({ error: null }, false, "orgs/refresh:start");
        const availableOrgs = await fetchFreshOrganizations();
        set(
          (state) => ({
            availableOrgs,
            selectedOrg: resolveSelectedOrg(state.selectedOrg, availableOrgs),
          }),
          false,
          "orgs/refresh:success",
        );
        return availableOrgs;
      },
    }),
    { name: "OrgStore", enabled: import.meta.env.DEV },
  ),
);
