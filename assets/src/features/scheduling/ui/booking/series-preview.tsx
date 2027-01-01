import { CircleCheck, CircleSlash, Clock } from "lucide-react";
import { useState } from "react";

import type { FreeTimesParams, SeriesOccurrence } from "@/features/scheduling/api/availability-api";
import { useSchedulingOrg } from "@/features/scheduling/hooks/use-scheduling";
import {
  overlapsSeries,
  type Replacements,
  seriesStarts,
} from "@/features/scheduling/model/series";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { formatDay, formatZoned } from "@/shared/utils/zoned-format";

import { FreeTimePicker } from "./free-time-picker";

// biome-ignore-start lint/style/useNamingConvention: These are GraphQL enum values.
const REASONS: Record<Exclude<SeriesOccurrence["status"], "FREE">, () => string> = {
  TAKEN: m.scheduling_series_taken,
  CLOSED: m.scheduling_series_closed,
  OUTSIDE_HOURS: m.scheduling_series_outside_hours,
  IN_THE_PAST: m.scheduling_series_in_the_past,
  NOT_BOOKABLE: m.scheduling_series_not_bookable,
  SKIPPED: m.scheduling_series_clock_change,
};
// biome-ignore-end lint/style/useNamingConvention: These are GraphQL enum values.

interface SeriesPreviewProps {
  occurrences: SeriesOccurrence[];
  /** What the free times of a replacement are for. */
  target: Pick<FreeTimesParams, "serviceId" | "scheduleId" | "staffId">;
  /** How long each appointment takes, with setup and cleanup. */
  minutes: number;
  replacements: Replacements;
  onReplacementsChange: (replacements: Replacements) => void;
}

/** Every date of a series. A date that isn't free is skipped unless staff pick another time. */
export function SeriesPreview({
  occurrences,
  target,
  minutes,
  replacements,
  onReplacementsChange,
}: Readonly<SeriesPreviewProps>) {
  const { timeZone } = useSchedulingOrg();
  const [editing, setEditing] = useState<{ date: string; day: string } | null>(null);

  const replace = (date: string, startsAt: string) => {
    onReplacementsChange({ ...replacements, [date]: startsAt });
    setEditing(null);
  };
  const otherStarts = (date: string) =>
    seriesStarts(
      occurrences.filter((occurrence) => occurrence.date !== date),
      replacements,
    );
  const skip = (date: string) => {
    const { [date]: _removed, ...rest } = replacements;
    onReplacementsChange(rest);
  };

  const count = seriesStarts(occurrences, replacements).length;
  return (
    <>
      {" "}
      <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">
        {m.scheduling_conflicts({ count, skipped: occurrences.length - count })}
      </p>
      <ul
        className="max-h-64 divide-y overflow-y-auto rounded-lg border text-sm"
        data-testid="series-preview"
      >
        {occurrences.map((occurrence) => {
          const { date, status } = occurrence;
          const replacement = replacements[date];
          return (
            <li
              key={date}
              className="flex flex-col gap-3 px-3 py-2"
              data-testid="series-occurrence"
            >
              <div className="flex flex-wrap items-center gap-2">
                <OccurrenceIcon free={status === "FREE"} replaced={Boolean(replacement)} />
                <span className="font-medium">{formatDay(date, "EEE d MMM yyyy")}</span>
                <span className="text-muted-foreground">
                  {occurrenceText(occurrence, replacement, timeZone)}
                </span>
                {status === "FREE" ? null : (
                  <span className="ms-auto flex gap-1">
                    {replacement ? (
                      <Button type="button" size="sm" variant="ghost" onClick={() => skip(date)}>
                        {m.scheduling_series_skip()}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setEditing(editing?.date === date ? null : { date, day: date })
                      }
                    >
                      {m.scheduling_series_pick_time()}
                    </Button>
                  </span>
                )}
              </div>
              {editing?.date === date ? (
                <FreeTimePicker
                  target={target}
                  date={editing.day}
                  onDateChange={(day) => setEditing({ date, day })}
                  value={replacement ?? null}
                  onChange={(startsAt) => replace(date, startsAt)}
                  isOffered={(time) => !overlapsSeries(time, otherStarts(date), minutes)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** The time that will be booked, or why the date is skipped. */
function occurrenceText(
  { status, startsAt }: SeriesOccurrence,
  replacement: string | undefined,
  timeZone: string,
): string {
  if (status === "FREE") {
    return startsAt ? formatZoned(startsAt, "HH:mm", timeZone) : "";
  }
  return replacement
    ? m.scheduling_series_replaced({ time: formatZoned(replacement, "EEE d MMM, HH:mm", timeZone) })
    : m.scheduling_series_skipped({ reason: REASONS[status]() });
}

function OccurrenceIcon({ free, replaced }: Readonly<{ free: boolean; replaced: boolean }>) {
  if (free) {
    return <CircleCheck className="size-4 text-success" aria-hidden />;
  }
  return replaced ? (
    <Clock className="size-4 text-info" aria-hidden />
  ) : (
    <CircleSlash className="size-4 text-warning" aria-hidden />
  );
}
