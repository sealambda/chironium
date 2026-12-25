import type { SeriesOccurrence } from "@/features/scheduling/api/scheduling-api";

/** Another time chosen for a date that isn't free, by date. */
export type Replacements = Record<string, string>;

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
