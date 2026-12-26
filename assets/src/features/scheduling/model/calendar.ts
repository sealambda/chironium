import { getISODay, parseISO } from "date-fns";

import type { CalendarEntry, Closure, Schedule } from "@/features/scheduling/api/scheduling-api";
import { isoToDateTimeInputParts, toDateTimeInput } from "@/shared/utils/date-time-input";

export const DAY_MINUTES = 24 * 60;
const SLOT_MINUTES = 30;
const DEFAULT_HOURS = { from: 8, to: 18 };

/** Part of a day, in wall-clock minutes since midnight. */
export interface Block {
  start: number;
  end: number;
}

type Period = Pick<CalendarEntry, "startsAt" | "endsAt">;

function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function toClock(minutes: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** The part of `period` that falls on `date` in `timeZone`. */
export function blockOn(date: string, period: Period, timeZone: string): Block {
  const minutesInto = (iso: string) => {
    const parts = isoToDateTimeInputParts(iso, timeZone);
    if (parts.date === date) {
      return toMinutes(parts.time);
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
        .map((window) => ({ start: toMinutes(window.startsAt), end: toMinutes(window.endsAt) }));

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
  return entries
    .filter((entry) => {
      const block = blockOn(date, entry, timeZone);
      return entry.scheduleId === schedule.id && block.end > block.start;
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Cuts free time into pieces to click, aligned to the half hour. */
export function slots(blocks: Block[]): Block[] {
  return blocks.flatMap((block) => {
    const pieces: Block[] = [];
    let start = block.start;
    while (start < block.end) {
      const end = Math.min((Math.floor(start / SLOT_MINUTES) + 1) * SLOT_MINUTES, block.end);
      pieces.push({ start, end });
      start = end;
    }
    return pieces;
  });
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

/** The instant of a wall-clock minute on a date. */
export function instantAt(date: string, minutes: number, timeZone: string): string {
  return new Date(toDateTimeInput(date, toClock(minutes), timeZone) ?? "").toISOString();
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
