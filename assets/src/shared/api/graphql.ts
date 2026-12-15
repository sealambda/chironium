import { ClientError, GraphQLClient, type RequestOptions, type Variables } from "graphql-request";

import * as m from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { ORG_QUERY_KEY } from "@/shared/utils/query-keys";
import { API_PATHS, AUTH_URLS } from "@/shared/utils/url-utils";

import { queryClient } from "./query-client";
import { getAuthHeaders } from "./request";

/**
 * Shared GraphQL helpers for API calls.
 */

/**
 * Check if an error indicates an authentication failure.
 */
function isAuthError(error: ClientError): boolean {
  const status = error.response.status;
  if (status === 401) {
    return true;
  }

  const hasAuthError = error.response.errors?.some(
    (err: { message: string; extensions?: { code?: string } }) =>
      err.message.toLowerCase().includes("unauthorized") ||
      err.message.toLowerCase().includes("unauthenticated") ||
      err.extensions?.code === "UNAUTHENTICATED",
  );

  return hasAuthError ?? false;
}

export async function requestGraphql<TResult>({
  document,
  variables,
  organizationId,
}: Pick<RequestOptions<Variables, TResult>, "document" | "variables"> & {
  organizationId?: string;
}): Promise<TResult> {
  // GraphQLClient requires an absolute URL.
  // Use current origin since the PWA is always served through Phoenix.
  const endpoint = `${window.location.origin}${API_PATHS.graphql}`;
  const client = new GraphQLClient(endpoint, {
    credentials: "include",
    headers: getAuthHeaders({
      "x-chironium-locale": getLocale(),
      ...(organizationId ? { "x-chironium-organizationid": `org_${organizationId}` } : {}),
    }),
  });

  try {
    return await client.request({
      document,
      variables,
    });
  } catch (error) {
    if (error instanceof ClientError) {
      // Handle authentication errors by redirecting to sign-in.
      // Phoenix will handle the redirect back after re-authentication.
      if (isAuthError(error)) {
        window.location.href = AUTH_URLS.signIn;
        throw new Error("Session expired - redirecting to sign-in", {
          cause: error,
        });
      }

      // The server refuses an organization the user has been removed from. Reloading the
      // accessible organizations moves the app off it.
      if (organizationId && error.response.status === 403) {
        void queryClient.invalidateQueries({ queryKey: ORG_QUERY_KEY });
        throw new Error(m.org_access_lost(), { cause: error });
      }

      const message = error.response.errors
        ?.map((err) => err.message)
        .filter(Boolean)
        .join(" ");
      throw new Error(message || "GraphQL error", { cause: error });
    }

    throw error;
  }
}
