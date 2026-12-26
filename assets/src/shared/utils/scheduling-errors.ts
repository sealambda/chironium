import * as m from "@/paraglide/messages";

/** The server names each booking conflict with a code, so it can be explained in any language. */
// biome-ignore-start lint/style/useNamingConvention: These are the codes the server sends.
const MESSAGES: Record<string, () => string> = {
  taken: m.scheduling_error_taken,
  closed: m.scheduling_error_closed,
  outside_hours: m.scheduling_error_outside_hours,
  in_the_past: m.scheduling_error_in_the_past,
  not_offered: m.scheduling_error_not_offered,
  not_bookable: m.scheduling_error_not_bookable,
  staff_only: m.scheduling_error_not_bookable,
  client_required: m.scheduling_error_client_required,
  session_full: m.scheduling_error_session_full,
  already_booked: m.scheduling_error_already_booked,
  changed: m.scheduling_error_changed,
  not_open: m.scheduling_error_not_open,
  no_show: m.scheduling_error_no_show,
  too_late_to_cancel: m.scheduling_error_too_late_to_cancel,
  rate_limited: m.scheduling_error_rate_limited,
  series_with_colleague: m.scheduling_error_series_with_colleague,
  forbidden: m.scheduling_error_forbidden,
};
// biome-ignore-end lint/style/useNamingConvention: These are the codes the server sends.

export function errorCode(error: unknown): string | null {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : null;
}

export function schedulingErrorMessage(error: unknown): string {
  return (MESSAGES[errorCode(error) ?? ""] ?? m.scheduling_error_generic)();
}
