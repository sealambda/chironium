import type { TadaPersistedDocumentNode } from "gql.tada";

import { getLocale } from "@/paraglide/runtime";
import { buildHeaders } from "@/shared/utils/request-utils";

/** A refused request, with the HTTP status or the server's error code. */
export class PersistedRequestError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = "PersistedRequestError";
    this.status = status;
    this.code = code;
  }
}

interface PersistedResponse<TResult> {
  data?: TResult | null;
  errors?: { message: string; code?: string }[];
}

/**
 * Runs a persisted document. Only the document's ID is sent; the server refuses
 * anything that isn't in its manifest.
 */
export async function requestPersisted<TResult, TVariables>(
  endpoint: string,
  document: TadaPersistedDocumentNode<TResult, TVariables>,
  variables?: TVariables,
): Promise<TResult> {
  const headers = new Headers(buildHeaders());
  headers.set("x-chironium-locale", getLocale());

  const response = await fetch(endpoint, {
    method: "POST",
    credentials: "same-origin",
    headers,
    body: JSON.stringify({ id: document.documentId, variables: variables ?? {} }),
  });
  if (!response.ok) {
    throw new PersistedRequestError(
      `Request to ${endpoint} failed with status ${response.status}.`,
      response.status,
      response.status === 429 ? "rate_limited" : null,
    );
  }

  const body = (await response.json()) as PersistedResponse<TResult>;
  if (body.errors?.length) {
    const code = body.errors.find((error) => error.code)?.code ?? null;
    const message = body.errors.map((error) => error.message).join(" ");
    throw new PersistedRequestError(message, response.status, code);
  }
  if (!body.data) {
    throw new PersistedRequestError(`${endpoint} returned no data.`, response.status);
  }
  return body.data;
}
