import { tzOffset } from "@date-fns/tz";

import { isoToDateTimeInputParts, toDateTimeInput } from "@/shared/utils/date-time-input";
import { formatZoned } from "@/shared/utils/zoned-format";

const MINUTE_MS = 60_000;

function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function toClock(minutes: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

interface RepeatedTime {
  start: number;
  minutes: number;
  transition: number;
}

const repeatedTimes = new Map<string, RepeatedTime | null>();

function findRepeatedTime(date: string, timeZone: string): RepeatedTime | null {
  // Include every possible UTC offset for this local date.
  const midnight = Date.parse(`${date}T00:00:00Z`) / MINUTE_MS;
  let left = midnight - 24 * 60;
  let right = midnight + 48 * 60;
  const offsetAt = (minute: number) => tzOffset(timeZone, new Date(minute * MINUTE_MS));
  const before = offsetAt(left);
  const after = offsetAt(right);
  if (after >= before) {
    return null;
  }

  // Some zones change off the UTC hour. Locate the first minute with the new offset.
  while (right - left > 1) {
    const middle = Math.floor((left + right) / 2);
    if (offsetAt(middle) === before) {
      left = middle;
    } else {
      right = middle;
    }
  }
  const transition = right * MINUTE_MS;
  const local = isoToDateTimeInputParts(new Date(transition).toISOString(), timeZone);
  return local.date === date
    ? { start: toMinutes(local.time), minutes: before - after, transition }
    : null;
}

function repeatedTime(date: string, timeZone: string) {
  const key = timeZone + date;
  if (!repeatedTimes.has(key)) {
    // Keep a few weeks of navigation without retaining every visited date.
    if (repeatedTimes.size >= 28) {
      repeatedTimes.clear();
    }
    repeatedTimes.set(key, findRepeatedTime(date, timeZone));
  }
  return repeatedTimes.get(key);
}

/**
 * Split a repeated interval evenly between its two occurrences so later hours
 * still line up across columns. Weekly hours use the first occurrence, as on the server.
 */
export function gridMinute(date: string, time: string, timeZone: string, iso?: string): number {
  const minute = toMinutes(time);
  const fold = repeatedTime(date, timeZone);
  if (!fold || minute < fold.start || minute >= fold.start + fold.minutes) {
    return minute;
  }
  const extra = iso && Date.parse(iso) >= fold.transition ? fold.minutes : 0;
  return fold.start + (minute - fold.start + extra) / 2;
}

function repeatedInstant(date: string, minute: number, timeZone: string) {
  const fold = repeatedTime(date, timeZone);
  if (!fold || minute < fold.start || minute >= fold.start + fold.minutes) {
    return null;
  }
  return new Date(
    fold.transition + ((minute - fold.start) * 2 - fold.minutes) * MINUTE_MS,
  ).toISOString();
}

export function instantAt(date: string, minute: number, timeZone: string): string {
  return (
    repeatedInstant(date, minute, timeZone) ??
    new Date(toDateTimeInput(date, toClock(minute), timeZone) ?? "").toISOString()
  );
}

export function clockLabel(date: string, minute: number, timeZone: string): string {
  const instant = repeatedInstant(date, minute, timeZone);
  return instant ? formatZoned(instant, "HH:mm xxx", timeZone) : toClock(minute);
}
