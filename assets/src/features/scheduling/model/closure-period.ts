import { subMinutes } from "date-fns";

import type { Closure } from "@/features/scheduling/api/scheduling-api";
import { formatZoned } from "@/shared/utils/zoned-format";

/** When a closure applies. Whole days are written without times. */
export function closurePeriod(
  { startsAt, endsAt }: Pick<Closure, "startsAt" | "endsAt">,
  timeZone: string,
): string {
  const isMidnight = (iso: string) => formatZoned(iso, "HH:mm", timeZone) === "00:00";
  if (!(isMidnight(startsAt) && isMidnight(endsAt))) {
    return `${formatZoned(startsAt, "d MMM yyyy, HH:mm", timeZone)} – ${formatZoned(endsAt, "d MMM yyyy, HH:mm", timeZone)}`;
  }
  // A whole last day ends when the next one starts.
  const lastDay = subMinutes(new Date(endsAt), 1).toISOString();
  const first = formatZoned(startsAt, "d MMM yyyy", timeZone);
  const last = formatZoned(lastDay, "d MMM yyyy", timeZone);
  return first === last ? first : `${first} – ${last}`;
}
