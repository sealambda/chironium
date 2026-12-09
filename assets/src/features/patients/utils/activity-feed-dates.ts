import { formatDistanceStrict, parseISO } from "date-fns";

import * as m from "@/paraglide/messages";
import { getDateLocale } from "@/shared/utils/date-locale";
import { isoToDateInput, toDateTimeStart, todayDateInput } from "@/shared/utils/date-time-input";

/**
 * Places a calendar date ("2026-10-20") at its midnight in `timeZone`, so the feed shows it on
 * that day. A UTC timestamp keeps the feed's sorting a plain string comparison.
 */
export function calendarDateToIso(date: string, timeZone: string | undefined) {
  return new Date(toDateTimeStart(date, timeZone) ?? date).toISOString();
}

/** The calendar day of a timestamp in `timeZone`, or in the browser's zone without one. */
export function toIsoDateString(isoTimestamp: string, timeZone?: string) {
  return isoToDateInput(isoTimestamp, timeZone);
}

/** Returns the localized "Today" label for dates that fall on today, or a relative day string otherwise. */
export function formatDayLabelFromIso(isoTimestamp: string, timeZone?: string): string {
  const day = toIsoDateString(isoTimestamp, timeZone);
  const today = todayDateInput(timeZone);
  if (day === today) {
    return m.activity_today();
  }

  // Both are plain calendar dates, so comparing them as local midnights counts whole days.
  return formatDistanceStrict(parseISO(day), parseISO(today), {
    addSuffix: true,
    unit: "day",
    locale: getDateLocale(),
  });
}
