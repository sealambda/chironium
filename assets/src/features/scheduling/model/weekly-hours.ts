import type { WorkingHours } from "@/features/scheduling/api/setup-api";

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
        [window.startsAt, window.endsAt].every((value) =>
          /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
        ) &&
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

/** Prefer an afternoon break, then use the next available gap. */
export function nextPeriod(hours: WorkingHours[], weekday: number) {
  const periods = hoursOn(hours, weekday).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (!periods.length) {
    return { weekday, startsAt: "09:00", endsAt: "13:00" };
  }
  const candidates = ["14:00", ...periods.map((w) => w.endsAt), "09:00", "00:00"];
  for (const start of candidates) {
    if (
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(start) ||
      periods.some((w) => w.startsAt <= start && w.endsAt > start)
    ) {
      continue;
    }
    const hour = Math.min(24, Number(start.slice(0, 2)) + 4);
    const limit = periods.find((w) => w.startsAt > start)?.startsAt ?? "23:59";
    const end = [
      limit,
      hour === 24 ? "23:59" : String(hour).padStart(2, "0") + start.slice(2),
    ].sort((a, b) => a.localeCompare(b))[0];
    if (end && end > start) {
      return { weekday, startsAt: start, endsAt: end };
    }
  }
  return null;
}
