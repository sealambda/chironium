import type { CalendarEntry } from "@/features/scheduling/api/calendar-api";
import * as m from "@/paraglide/messages";
import { formatPersonName } from "@/shared/utils/person-utils";

import { ATTENDEE_STATUS } from "./attendee-status";

/** What a calendar shows for an entry: "Check-up · Anna K.", "Yoga 8/12", or "Busy". */
export function entryLabel(entry: CalendarEntry): string {
  const { appointment } = entry;
  if (!appointment) {
    return m.scheduling_busy();
  }
  const { service, places, placesTaken } = appointment;
  if (places > 1) {
    return `${service.name} ${placesTaken}/${places}${placesTaken >= places ? ` · ${m.scheduling_full()}` : ""}`;
  }
  const attendee = appointment.attendees.find(({ status }) => status !== "CANCELLED");
  return attendee
    ? `${formatPersonName(attendee.patient.person?.name)} · ${service.name}`
    : service.name;
}

export function entryDetails(appointment: CalendarEntry["appointment"]) {
  if (!appointment) {
    return "";
  }
  const room = appointment.allocations.find((a) => a.active && a.schedule.kind === "ROOM")?.schedule
    .name;
  const status = appointment.attendees.find((a) => a.status !== "CANCELLED")?.status;
  return [
    appointment.online ? m.scheduling_online() : room,
    appointment.places === 1 && status ? ATTENDEE_STATUS[status].label() : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
