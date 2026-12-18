import { usePostHog } from "@posthog/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { ORG_QUERY_KEY } from "@/shared/utils/query-keys";
import { runtimeConfig } from "@/shared/utils/runtime-config";

import { useOrgStore } from "./org-store";
import { fetchAccessibleOrganizations } from "./organizations-api";

/**
 * Syncs the org store with accessible organization queries, and tags analytics with the
 * selected organization. Render within authenticated routes to keep org state fresh.
 */
export function OrgStoreSync() {
  const setFromQuery = useOrgStore((state) => state.setFromQuery);
  const { data, isLoading, error } = useQuery({
    queryKey: ORG_QUERY_KEY,
    queryFn: fetchAccessibleOrganizations,
  });

  useEffect(() => {
    let normalizedError: Error | null = null;
    if (error instanceof Error) {
      normalizedError = error;
    } else if (error) {
      normalizedError = new Error("Unknown error");
    }
    setFromQuery({
      availableOrgs: data ?? [],
      loading: isLoading,
      error: normalizedError,
    });
  }, [data, isLoading, error, setFromQuery]);

  const posthog = usePostHog();
  const selectedOrg = useOrgStore((state) => state.selectedOrg);

  // Tags later events with the organization so usage can be compared per clinic. A demo
  // runs cookieless with throwaway organizations, so grouping it would only add noise.
  useEffect(() => {
    if (!(selectedOrg && runtimeConfig.posthogKey) || runtimeConfig.demo) {
      return;
    }
    posthog?.group("organization", selectedOrg.id, { name: selectedOrg.name });
  }, [selectedOrg, posthog]);

  return null;
}
