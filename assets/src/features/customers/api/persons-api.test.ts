import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchPersonPage } from "@/features/customers/api/persons-api";
import { DEFAULT_CUSTOMER_LIST_FILTERS } from "@/features/customers/model/person-filter-preferences";

const PERSONS_PAGE_SIZE = 50;
const requestGraphqlMock = vi.hoisted(() => vi.fn());

vi.mock("@/shared/api/graphql", () => ({
  requestGraphql: requestGraphqlMock,
}));

function respondWith(personCount: number) {
  requestGraphqlMock.mockResolvedValueOnce({
    listPersons: {
      results: Array.from({ length: personCount }, (_, i) => ({
        id: `person-${i}`,
        latestSubscription: null,
      })),
      count: 120,
      endKeyset: "keyset-end",
    },
  });
}

const fetchPage = (cursor: string | null) =>
  fetchPersonPage("org-1", {
    sort: "moreRecent",
    filters: DEFAULT_CUSTOMER_LIST_FILTERS,
    search: "",
    cursor,
  });

describe("fetchPersonPage", () => {
  afterEach(() => {
    requestGraphqlMock.mockReset();
  });

  it("returns a cursor after a full page and asks for the count only on the first page", async () => {
    respondWith(PERSONS_PAGE_SIZE);
    const first = await fetchPage(null);

    expect(first.nextCursor).toBe("keyset-end");
    expect(first.count).toBe(120);
    expect(requestGraphqlMock.mock.calls[0]?.[0].variables).toMatchObject({ withCount: true });

    respondWith(PERSONS_PAGE_SIZE);
    await fetchPage("keyset-end");

    expect(requestGraphqlMock.mock.calls[1]?.[0].variables).toMatchObject({
      after: "keyset-end",
      withCount: false,
    });
  });

  it("stops after a short page", async () => {
    respondWith(PERSONS_PAGE_SIZE - 1);

    expect((await fetchPage("keyset-end")).nextCursor).toBeNull();
  });
});
