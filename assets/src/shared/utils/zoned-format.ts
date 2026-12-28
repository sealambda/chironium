import { format, parseISO } from "date-fns";

import { getLocale } from "@/paraglide/runtime";

import { getDateLocale } from "./date-locale";
import { inZone } from "./date-time-input";

/** Formats an instant in `timeZone` and the current language. */
export function formatZoned(iso: string, pattern: string, timeZone: string): string {
  return format(parseISO(iso), pattern, { locale: getDateLocale(), ...inZone(timeZone) });
}

/** Formats a calendar date, such as "2026-01-12", in the current language. */
export function formatDay(date: string, pattern: string): string {
  return format(parseISO(date), pattern, { locale: getDateLocale() });
}

/** An appointment's start in full, written like the emails and the cancel page. */
export function formatStart(iso: string, timeZone: string): string {
  const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: "full", timeZone });
  return `${date.format(parseISO(iso))}, ${formatZoned(iso, "HH:mm", timeZone)}`;
}
