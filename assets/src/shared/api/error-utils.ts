/**
 * Utilities for handling GraphQL mutation errors.
 */

interface GraphQLError {
  message?: string | null;
  code?: string | null;
  fields?: string[] | null;
}

interface MutationPayload<T> {
  result?: T | null;
  errors?: GraphQLError[] | null;
}

/**
 * A failed mutation, with the input fields the server blamed (snake_case, e.g. `expires_at`)
 * and its error code, when the document asks for it.
 */
export class MutationError extends Error {
  readonly fields: string[];
  readonly code: string | null;

  constructor(message: string, fields: string[], code: string | null = null) {
    super(message);
    this.name = "MutationError";
    this.fields = fields;
    this.code = code;
  }
}

/**
 * Extract and throw error from mutation payload if result is missing.
 * Returns the result if successful.
 */
export function unwrapMutationResult<T>(
  payload: MutationPayload<T> | null | undefined,
  fallbackMessage: string,
): T {
  if (payload?.result) {
    return payload.result;
  }

  const errorMessage =
    payload?.errors
      ?.map((e) => e.message)
      .filter(Boolean)
      .join(" ") || fallbackMessage;

  throw new MutationError(
    errorMessage,
    payload?.errors?.flatMap((e) => e.fields ?? []) ?? [],
    payload?.errors?.find((e) => e.code)?.code ?? null,
  );
}
