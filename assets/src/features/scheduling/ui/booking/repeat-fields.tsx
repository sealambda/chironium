import { useEffect, useState } from "react";

import { useSeriesPreview } from "@/features/scheduling/hooks/use-scheduling";
import { type Replacements, seriesStarts } from "@/features/scheduling/model/series";
import * as m from "@/paraglide/messages";
import { Checkbox } from "@/shared/ui/checkbox";
import { Field, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Skeleton } from "@/shared/ui/skeleton";

import { SeriesPreview } from "./series-preview";

const MAX_OCCURRENCES = 52;

interface RepeatFieldsProps {
  repeats: boolean;
  onRepeatsChange: (repeats: boolean) => void;
  intervalWeeks: string;
  occurrences: string;
  onIntervalChange: (value: string) => void;
  onOccurrencesChange: (value: string) => void;
  target: { serviceId: string; scheduleId: string | undefined; startsAt: string };
  onStartsChange: (starts: string[]) => void;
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
  onStartsChange,
}: Readonly<RepeatFieldsProps>) {
  const weeks = Number(intervalWeeks);
  const count = Number(occurrences);
  const isValid = weeks >= 1 && weeks <= MAX_OCCURRENCES && count >= 2 && count <= MAX_OCCURRENCES;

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
                max={MAX_OCCURRENCES}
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
              onStartsChange={onStartsChange}
            />
          ) : (
            <p className="text-sm text-destructive">
              {m.scheduling_repeat_invalid({ max: MAX_OCCURRENCES })}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

function RepeatPreview({
  params,
  onStartsChange,
}: Readonly<{
  params: Parameters<typeof useSeriesPreview>[0];
  onStartsChange: (starts: string[]) => void;
}>) {
  const { data } = useSeriesPreview(params);
  const [replacements, setReplacements] = useState<Replacements>({});

  useEffect(() => {
    onStartsChange(data ? seriesStarts(data, replacements) : []);
    // Without a preview there is nothing to book.
    return () => onStartsChange([]);
  }, [data, replacements, onStartsChange]);

  if (!data) {
    return <Skeleton className="h-24 w-full" />;
  }
  return (
    <SeriesPreview
      occurrences={data}
      params={params}
      replacements={replacements}
      onReplacementsChange={setReplacements}
    />
  );
}
