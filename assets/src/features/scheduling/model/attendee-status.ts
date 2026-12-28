import type { AttendeeStatus } from "@/features/scheduling/api/appointments-api";
import * as m from "@/paraglide/messages";

// biome-ignore-start lint/style/useNamingConvention: These are GraphQL enum values.
export const ATTENDEE_STATUS: Record<
  AttendeeStatus,
  { label: () => string; variant: "info" | "success" | "warning" | "outline" }
> = {
  BOOKED: { label: m.scheduling_status_booked, variant: "info" },
  ARRIVED: { label: m.scheduling_status_arrived, variant: "success" },
  NO_SHOW: { label: m.scheduling_status_no_show, variant: "warning" },
  CANCELLED: { label: m.scheduling_status_cancelled, variant: "outline" },
};
// biome-ignore-end lint/style/useNamingConvention: These are GraphQL enum values.
