import type { Schedule, SchedulingSetup, Service } from "@/features/scheduling/api/scheduling-api";
import * as m from "@/paraglide/messages";

import { byName, scheduleName } from "./schedules";

const ANYONE = "anyone";

function bookableSchedules(setup: SchedulingSetup, service: Service | undefined): Schedule[] {
  const linked = new Set(service?.schedules.map((schedule) => schedule.id));
  return setup.schedules.filter((schedule) => schedule.bookable && linked.has(schedule.id));
}

/** Services the user can book, on the chosen schedule if there is one. */
export function offeredServices(setup: SchedulingSetup, scheduleId: string | undefined): Service[] {
  return setup.services.filter((service) => {
    const schedules = bookableSchedules(setup, service);
    return (
      schedules.some((schedule) => schedule.kind === "STAFF" && schedule.manageable) &&
      (!scheduleId || schedules.some((schedule) => schedule.id === scheduleId))
    );
  });
}

/**
 * Who can provide the service. `wantedId` is the practitioner picked in the dialog, or
 * the schedule clicked in the calendar, which may be a room.
 */
export function bookingChoices(
  setup: SchedulingSetup,
  service: Service | undefined,
  wantedId: string,
) {
  const available = bookableSchedules(setup, service);
  const staff = available.filter((schedule) => schedule.kind === "STAFF");
  const manageable = staff.filter((schedule) => schedule.manageable).sort(byName);
  const room = available.find((schedule) => schedule.id === wantedId && schedule.kind !== "STAFF");

  const staffOptions = manageable.map((schedule) => ({
    value: schedule.id,
    label: scheduleName(schedule),
  }));
  // Only someone who may book every practitioner can leave the choice open. With a
  // single one there is no choice, and that may be the practitioner booking.
  if (manageable.length === staff.length && staff.length > 1) {
    staffOptions.unshift({ value: ANYONE, label: m.scheduling_anyone() });
  }

  const wanted = staffOptions.find((option) => option.value === wantedId) ?? staffOptions[0];
  const staffValue = wanted?.value ?? "";
  const chosenStaffId = staffValue === ANYONE ? undefined : staffValue;
  return { room, staffOptions, staffValue, scheduleId: room?.id ?? chosenStaffId };
}
