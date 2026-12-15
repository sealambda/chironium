import { afterEach, describe, expect, it, vi } from "vitest";

import { queryClient } from "@/shared/api/query-client";
import { ORG_QUERY_KEY } from "@/shared/utils/query-keys";

import { storePreference } from "./org-preferences";
import { useOrgStore } from "./org-store";
import type { OrganizationRecord } from "./organizations-api";

const { fetchAccessibleOrganizations } = vi.hoisted(() => ({
  fetchAccessibleOrganizations: vi.fn(),
}));

vi.mock("./organizations-api", () => ({ fetchAccessibleOrganizations }));

const org = (id: string) => ({ id }) as OrganizationRecord;

/** Leaves a list in the cache that is still within its freshness window. */
function cacheRecentList(orgs: OrganizationRecord[]) {
  queryClient.setQueryData(ORG_QUERY_KEY, orgs);
}

function sync(availableOrgs: OrganizationRecord[]) {
  useOrgStore.getState().setFromQuery({ availableOrgs, loading: false, error: null });
  return useOrgStore.getState().selectedOrg?.id;
}

describe("useOrgStore", () => {
  afterEach(() => {
    storePreference(null);
    useOrgStore.setState({ selectedOrg: null, availableOrgs: [] });
    queryClient.clear();
    vi.clearAllMocks();
  });

  it("selects the preferred organization", () => {
    storePreference("second");

    expect(sync([org("first"), org("second")])).toBe("second");
  });

  it("selects the first organization when the preferred one no longer exists", () => {
    storePreference("deleted-demo-org");

    expect(sync([org("new-demo-org")])).toBe("new-demo-org");
  });

  it("refreshes from the server even when a recent list is cached", async () => {
    cacheRecentList([org("first")]);
    fetchAccessibleOrganizations.mockResolvedValue([org("first"), org("joined")]);

    const refreshed = await useOrgStore.getState().refreshOrgs();

    expect(refreshed.map((item) => item.id)).toEqual(["first", "joined"]);
  });

  it("drops a list request that started before the change", async () => {
    let finishEarlierRequest: (orgs: OrganizationRecord[]) => void = () => undefined;
    fetchAccessibleOrganizations.mockReturnValueOnce(
      new Promise<OrganizationRecord[]>((resolve) => {
        finishEarlierRequest = resolve;
      }),
    );
    // For example the refetch a browser tab starts when it regains focus.
    const earlierRequest = queryClient
      .fetchQuery({ queryKey: ORG_QUERY_KEY, queryFn: fetchAccessibleOrganizations })
      .catch(() => undefined);
    fetchAccessibleOrganizations.mockResolvedValue([org("first"), org("joined")]);

    const refreshed = useOrgStore.getState().refreshOrgs();
    finishEarlierRequest([org("first")]);
    await earlierRequest;

    expect((await refreshed).map((item) => item.id)).toEqual(["first", "joined"]);
  });

  it("selects an organization created after the list was cached", async () => {
    cacheRecentList([org("first")]);
    fetchAccessibleOrganizations.mockResolvedValue([org("first"), org("created")]);

    await useOrgStore.getState().selectOrg("created");

    expect(useOrgStore.getState().selectedOrg?.id).toBe("created");
  });
});
