import type { TadaPersistedDocumentNode } from "gql.tada";

import { PersistedRequestError, requestPersisted } from "@/shared/api/persisted";

/** The guest session is gone: submitted, cancelled, expired or signed out. */
export class PortalSessionError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PortalSessionError";
  }
}

/** Runs a persisted document against `/portal/gql`. */
export async function requestPortal<TResult, TVariables>(
  document: TadaPersistedDocumentNode<TResult, TVariables>,
  variables?: TVariables,
): Promise<TResult> {
  try {
    return await requestPersisted("/portal/gql", document, variables);
  } catch (error) {
    if (error instanceof PersistedRequestError && error.status === 401) {
      throw new PortalSessionError("The portal session has ended.", { cause: error });
    }
    throw error;
  }
}
