import type { SeriesOccurrence } from "@/features/scheduling/api/availability-api";

/** Another time chosen for a date that isn't free, by date. */
export type Replacements = Record<string, string>;

/** Whether an appointment at `time` would overlap another one of the same series. */
export function overlapsSeries(time: string, starts: string[], minutes: number): boolean {
  const at = new Date(time).getTime();
  return starts.some((start) => Math.abs(new Date(start).getTime() - at) < minutes * 60_000);
}

/** The starts to book: the free dates and the replaced ones, without the skipped ones. */
export function seriesStarts(
  occurrences: SeriesOccurrence[],
  replacements: Replacements,
): string[] {
  return occurrences.flatMap((occurrence) => {
    const startsAt =
      occurrence.status === "FREE" ? occurrence.startsAt : replacements[occurrence.date];
    return startsAt ? [startsAt] : [];
  });
}
