import type { CalendarEntry } from "@/features/scheduling/api/scheduling-api";
import * as m from "@/paraglide/messages";
import { formatPersonName } from "@/shared/utils/person-utils";

/** What a calendar shows for an entry: "Check-up · Anna K.", "Yoga 8/12", or "Busy". */
export function entryLabel(entry: CalendarEntry): string {
  const { appointment } = entry;
  if (!appointment) {
    return m.scheduling_busy();
  }
  const { service, places, placesTaken } = appointment;
  if (places > 1) {
    return `${service.name} ${placesTaken}/${places}`;
  }
  const attendee = appointment.attendees.find(({ status }) => status !== "CANCELLED");
  return attendee
    ? `${service.name} · ${formatPersonName(attendee.patient.person?.name)}`
    : service.name;
}
