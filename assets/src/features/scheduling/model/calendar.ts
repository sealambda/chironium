import { addDays, formatISO, getISODay, parseISO } from "date-fns";

import type { CalendarEntry } from "@/features/scheduling/api/calendar-api";
import type { Closure } from "@/features/scheduling/api/closures-api";
import type { Schedule } from "@/features/scheduling/api/setup-api";
import { isoToDateTimeInputParts, toDateTimeStart } from "@/shared/utils/date-time-input";

import { gridMinute } from "./calendar-clock";

export const DAY_MINUTES = 24 * 60;

const DEFAULT_HOURS = { from: 8, to: 18 };

/** Part of a day in calendar grid coordinates. */
export interface Block {
  start: number;
  end: number;
}

type Period = Pick<CalendarEntry, "startsAt" | "endsAt">;

/** The part of `period` that falls on `date` in `timeZone`. */
export function blockOn(date: string, period: Period, timeZone: string): Block {
  const minutesInto = (iso: string) => {
    const parts = isoToDateTimeInputParts(iso, timeZone);
    if (parts.date === date) {
      return gridMinute(date, parts.time, timeZone, iso);
    }
    return parts.date < date ? 0 : DAY_MINUTES;
  };
  return { start: minutesInto(period.startsAt), end: minutesInto(period.endsAt) };
}

function subtract(blocks: Block[], taken: Block[]): Block[] {
  return taken.reduce(
    (rest, busy) =>
      rest
        .flatMap((block) => [
          { start: block.start, end: Math.min(block.end, busy.start) },
          { start: Math.max(block.start, busy.end), end: block.end },
        ])
        .filter((block) => block.end > block.start),
    blocks,
  );
}

interface DayContext {
  date: string;
  schedule: Schedule;
  entries: CalendarEntry[];
  closures: Closure[];
  timeZone: string;
}

/** When a schedule is open on a day: its weekly hours without closures. */
export function openBlocks({
  date,
  schedule,
  closures,
  timeZone,
}: Omit<DayContext, "entries">): Block[] {
  const weekday = getISODay(parseISO(date));
  // Like on the server: a room without weekly hours is always open, staff never are.
  const alwaysOpen = schedule.kind !== "STAFF" && schedule.workingHours.length === 0;
  const hours = alwaysOpen
    ? [{ start: 0, end: DAY_MINUTES }]
    : schedule.workingHours
        .filter((window) => window.weekday === weekday)
        .map((window) => ({
          start: gridMinute(date, window.startsAt, timeZone),
          end: gridMinute(date, window.endsAt, timeZone),
        }));

  const closed = closures
    .filter((closure) => closure.scheduleId === null || closure.scheduleId === schedule.id)
    .map((closure) => blockOn(date, closure, timeZone));
  return subtract(hours, closed);
}

/** What is open and not taken yet. */
export function freeBlocks(day: DayContext): Block[] {
  const taken = entriesOn(day).map((entry) => blockOn(day.date, entry, day.timeZone));
  return subtract(openBlocks(day), taken);
}

/** The schedule's entries on a day, in order. */
export function entriesOn({
  date,
  schedule,
  entries,
  timeZone,
}: Omit<DayContext, "closures">): CalendarEntry[] {
  const tomorrow = formatISO(addDays(parseISO(date), 1), { representation: "date" });
  const from = Date.parse(toDateTimeStart(date, timeZone) ?? "");
  const to = Date.parse(toDateTimeStart(tomorrow, timeZone) ?? "");
  return entries
    .filter(
      (entry) =>
        entry.scheduleId === schedule.id &&
        Date.parse(entry.startsAt) < to &&
        Date.parse(entry.endsAt) > from,
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

/** Preserve the server's start times, including offsets for setup. */
export function slots<T extends { minute: number }>(blocks: Block[], openings: T[]) {
  return blocks.flatMap((block) => {
    const inside = openings.filter((o) => o.minute >= block.start && o.minute < block.end);
    return inside.map((opening, i) => ({
      opening,
      start: opening.minute,
      end: Math.min(inside[i + 1]?.minute ?? block.end, opening.minute + 30),
    }));
  });
}

export function closuresOn({ date, schedule, closures, timeZone }: Omit<DayContext, "entries">) {
  return closures
    .filter((c) => !c.scheduleId || c.scheduleId === schedule.id)
    .map((c) => ({ ...blockOn(date, c, timeZone), reason: c.reason }))
    .filter((c) => c.end > c.start);
}

/** The hours a calendar must show. Always-open rooms get the default hours, unless others are set. */
export function visibleHours(open: Block[], taken: Block[] = []): { from: number; to: number } {
  const limited = open.filter((block) => block.end - block.start < DAY_MINUTES);
  const base =
    limited.length > 0 ? limited : [{ start: DEFAULT_HOURS.from * 60, end: DEFAULT_HOURS.to * 60 }];
  const shown = [...base, ...taken];
  return {
    from: Math.floor(Math.min(...shown.map((block) => block.start)) / 60),
    to: Math.ceil(Math.max(...shown.map((block) => block.end)) / 60),
  };
}

export type AgendaItem =
  | { type: "entry"; block: Block; entry: CalendarEntry }
  | { type: "free"; block: Block };

/** A day as a list: appointments with the free time between them. */
export function agenda(day: DayContext): AgendaItem[] {
  const items: AgendaItem[] = [
    ...entriesOn(day).map((entry) => ({
      type: "entry" as const,
      entry,
      // People read appointment times. Setup and cleanup only limit the free time.
      block: blockOn(day.date, entry.appointment ?? entry, day.timeZone),
    })),
    ...freeBlocks(day).map((block) => ({ type: "free" as const, block })),
  ];
  return items.sort((a, b) => a.block.start - b.block.start);
}
