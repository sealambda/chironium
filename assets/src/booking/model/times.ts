import type { TimeOption } from "@/booking/api/booking-api";
import { isoToDateInput } from "@/shared/utils/date-time-input";

/** Groups times by local date, in order. */
export function timesByDay(times: TimeOption[], timeZone: string): Map<string, TimeOption[]> {
  const days = new Map<string, TimeOption[]>();
  for (const time of times) {
    const day = isoToDateInput(time.startsAt, timeZone);
    days.set(day, [...(days.get(day) ?? []), time]);
  }
  return days;
}

/** The free times closest to one that was taken, in order. Full sessions are left out. */
export function nearestTimes(times: TimeOption[], wanted: string, count: number): TimeOption[] {
  const distance = (time: TimeOption) =>
    Math.abs(new Date(time.startsAt).getTime() - new Date(wanted).getTime());
  return times
    .filter((time) => time.placesLeft !== 0)
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, count)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
