import type { WorkingHours } from "@/features/scheduling/api/scheduling-api";

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** Monday 12 January 2026 plus `weekday - 1` days, only to name the weekday. */
export function weekdayDate(weekday: number): string {
  return `2026-01-${11 + weekday}`;
}

export function hoursOn(hours: WorkingHours[], weekday: number): WorkingHours[] {
  return hours.filter((window) => window.weekday === weekday);
}

/** Whether every window ends after it starts, and none overlap on the same day. */
export function areValidHours(hours: WorkingHours[]): boolean {
  return WEEKDAYS.every((weekday) => {
    const windows = hoursOn(hours, weekday).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return windows.every((window, index) => {
      const previous = windows[index - 1];
      return (
        window.startsAt !== "" &&
        window.startsAt < window.endsAt &&
        (!previous || previous.endsAt <= window.startsAt)
      );
    });
  });
}

/** Copies Monday's windows to Tuesday through Friday. */
export function copyMondayToWeekdays(hours: WorkingHours[]): WorkingHours[] {
  const monday = hoursOn(hours, 1);
  const weekend = hours.filter((window) => window.weekday > 5);
  return [
    ...[1, 2, 3, 4, 5].flatMap((weekday) => monday.map((window) => ({ ...window, weekday }))),
    ...weekend,
  ];
}
