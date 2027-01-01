import { useEffect, useState } from "react";

import { useSeriesPreview } from "@/features/scheduling/hooks/use-scheduling";
import { type Replacements, seriesStarts } from "@/features/scheduling/model/series";
import { ActionError } from "@/features/scheduling/ui/action-error";
import * as m from "@/paraglide/messages";
import { Checkbox } from "@/shared/ui/checkbox";
import { Field, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";
import { schedulingErrorMessage } from "@/shared/utils/scheduling-errors";

import { SeriesPreview } from "./series-preview";

const MAX_WEEKS = 12;
const MAX_OCCURRENCES = 52;

/** What to book: the starts, all with the same practitioner. */
export interface SeriesChoice {
  starts: string[];
  staffId?: string | null;
}

export const NO_SERIES: SeriesChoice = { starts: [] };

interface RepeatFieldsProps {
  repeats: boolean;
  onRepeatsChange: (repeats: boolean) => void;
  intervalWeeks: string;
  occurrences: string;
  onIntervalChange: (value: string) => void;
  onOccurrencesChange: (value: string) => void;
  target: { serviceId: string; scheduleId: string | undefined; startsAt: string };
  /** How long each appointment takes, with setup and cleanup. */
  minutes: number;
  onSeriesChange: (series: SeriesChoice) => void;
}

/** How often to repeat, and what happens on each date. */
export function RepeatFields({
  repeats,
  onRepeatsChange,
  intervalWeeks,
  occurrences,
  onIntervalChange,
  onOccurrencesChange,
  target,
  minutes,
  onSeriesChange,
}: Readonly<RepeatFieldsProps>) {
  const weeks = Number(intervalWeeks);
  const count = Number(occurrences);
  const isValid =
    Number.isInteger(count) &&
    Number.isInteger(weeks) &&
    weeks >= 1 &&
    weeks <= MAX_WEEKS &&
    count >= 2 &&
    count <= MAX_OCCURRENCES;

  return (
    <div className="flex flex-col gap-3">
      <Field orientation="horizontal">
        <Checkbox
          id="repeat"
          checked={repeats}
          onCheckedChange={(checked) => onRepeatsChange(checked === true)}
        />
        <FieldLabel htmlFor="repeat">{m.scheduling_repeat()}</FieldLabel>
      </Field>
      {repeats ? (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Field>
              <FieldLabel htmlFor="repeat-weeks">{m.scheduling_repeat_weeks()}</FieldLabel>
              <Input
                id="repeat-weeks"
                type="number"
                min={1}
                max={MAX_WEEKS}
                value={intervalWeeks}
                onChange={(event) => onIntervalChange(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="repeat-count">{m.scheduling_repeat_count()}</FieldLabel>
              <Input
                id="repeat-count"
                type="number"
                min={2}
                max={MAX_OCCURRENCES}
                value={occurrences}
                onChange={(event) => onOccurrencesChange(event.target.value)}
              />
            </Field>
          </div>
          {isValid ? (
            <RepeatPreview
              // Choices made for other dates don't apply to a new set of dates.
              key={`${weeks}-${count}-${target.serviceId}-${target.scheduleId}-${target.startsAt}`}
              params={{ ...target, intervalWeeks: weeks, occurrences: count }}
              minutes={minutes}
              onSeriesChange={onSeriesChange}
            />
          ) : (
            <p className="text-sm text-destructive">
              {m.scheduling_repeat_invalid({ weeks: MAX_WEEKS, max: MAX_OCCURRENCES })}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

function RepeatPreview({
  params,
  minutes,
  onSeriesChange,
}: Readonly<{
  params: Parameters<typeof useSeriesPreview>[0];
  minutes: number;
  onSeriesChange: (series: SeriesChoice) => void;
}>) {
  const { data, error, isFetching } = useSeriesPreview(params);
  const [replacements, setReplacements] = useState<Replacements>({});

  useEffect(() => {
    onSeriesChange(
      data && !error && !isFetching
        ? { starts: seriesStarts(data, replacements), staffId: data[0]?.staffId }
        : NO_SERIES,
    );
    // Without a preview there is nothing to book.
    return () => onSeriesChange(NO_SERIES);
  }, [data, error, isFetching, replacements, onSeriesChange]);

  if (error) {
    return <ActionError message={schedulingErrorMessage(error)} />;
  }
  if (!data) {
    return <Skeleton className="h-24 w-full" />;
  }
  return (
    <SeriesPreview
      occurrences={data}
      target={{ ...params, staffId: data[0]?.staffId }}
      minutes={minutes}
      replacements={replacements}
      onReplacementsChange={setReplacements}
    />
  );
}
