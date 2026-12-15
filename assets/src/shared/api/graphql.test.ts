import { ClientError } from "graphql-request";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as m from "@/paraglide/messages";
import { requestGraphql } from "@/shared/api/graphql";
import { ORG_QUERY_KEY } from "@/shared/utils/query-keys";

import { queryClient } from "./query-client";

const request = vi.hoisted(() => vi.fn());

vi.mock("graphql-request", async (importOriginal) => {
  const actual = await importOriginal<typeof import("graphql-request")>();
  return {
    ...actual,
    // biome-ignore lint/style/useNamingConvention: mirrors the library's export name.
    GraphQLClient: class {
      request = request;
    },
  };
});

function forbidden(): ClientError {
  return new ClientError(
    { status: 403, headers: new Headers(), body: "Forbidden" },
    { query: "query { ok }" },
  );
}

describe("requestGraphql", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    request.mockReset();
  });

  it("reloads the accessible organizations when the server refuses the organization", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
    request.mockRejectedValue(forbidden());

    await expect(
      requestGraphql({ document: "query { ok }", organizationId: "org-1" }),
    ).rejects.toThrow(m.org_access_lost());

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ORG_QUERY_KEY });
  });

  it("leaves the organizations alone when the refused request named none", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
    request.mockRejectedValue(forbidden());

    await expect(requestGraphql({ document: "query { ok }" })).rejects.toThrow("GraphQL error");

    expect(invalidate).not.toHaveBeenCalled();
  });
});
