import { addDays, parseISO } from "date-fns";

import type { FreeTimesParams } from "@/features/scheduling/api/availability-api";
import { useFreeTimes, useSchedulingOrg } from "@/features/scheduling/hooks/use-scheduling";
import { LoadError } from "@/features/scheduling/ui/load-error";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { DatePickerString } from "@/shared/ui/date-picker";
import { Field, FieldLabel } from "@/shared/ui/field";
import { Skeleton } from "@/shared/ui/skeleton";
import { isoToDateInput, toDateInput } from "@/shared/utils/date-time-input";
import { formatDay, formatZoned } from "@/shared/utils/zoned-format";

// Looks two weeks ahead, to offer the next free day when the chosen one is full.
const LOOKAHEAD_DAYS = 13;

interface FreeTimePickerProps {
  /** The service to book, or the appointment to move. */
  target: Pick<FreeTimesParams, "serviceId" | "appointmentId" | "scheduleId" | "staffId">;
  date: string;
  onDateChange: (date: string) => void;
  value: string | null;
  onChange: (startsAt: string) => void;
  /** Leaves out free times that the user is about to take. */
  isOffered?: (time: string) => boolean;
}

/** Picks a day and one of its free times. */
export function useTimeOptions(
  target: FreeTimePickerProps["target"],
  date: string,
  value: string | null,
) {
  const { timeZone } = useSchedulingOrg();
  const query = useFreeTimes(
    { ...target, from: date, to: toDateInput(addDays(parseISO(date), LOOKAHEAD_DAYS)) },
    Boolean((target.serviceId || target.appointmentId) && date),
  );
  const valid = Boolean(
    value &&
      !query.isError &&
      !query.isFetching &&
      isoToDateInput(value, timeZone) === date &&
      Date.parse(value) > Date.now() &&
      query.data?.some((time) => Date.parse(time) === Date.parse(value)),
  );
  return { ...query, valid };
}

export function FreeTimePicker(props: Readonly<FreeTimePickerProps>) {
  const options = useTimeOptions(props.target, props.date, props.value);
  return <TimeOptions {...props} options={options} />;
}
export function TimeOptions({
  options,
  date,
  onDateChange,
  value,
  onChange,
  isOffered = () => true,
}: Readonly<Omit<FreeTimePickerProps, "target"> & { options: ReturnType<typeof useTimeOptions> }>) {
  const { timeZone } = useSchedulingOrg();
  const { data: free, isLoading, isError, refetch } = options;

  const data = isError
    ? undefined
    : free?.filter((time) => Date.parse(time) > Date.now() && isOffered(time));
  const times = (data ?? []).filter((time) => isoToDateInput(time, timeZone) === date);
  const nextDay = data?.[0] ? isoToDateInput(data[0], timeZone) : null;
  const selected = value ? new Date(value).getTime() : null;
  const isSelectedToday = value !== null && isoToDateInput(value, timeZone) === date;
  const isSelectedFree = times.some((time) => new Date(time).getTime() === selected);

  return (
    <div className="flex flex-col gap-3">
      <Field>
        <FieldLabel>{m.common_date()}</FieldLabel>
        <DatePickerString
          value={date}
          onChange={(next) => next && next !== date && onDateChange(next)}
          inputTestId="free-time-date"
        />
      </Field>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">{m.scheduling_free_times()}</p>
        {isLoading ? <Skeleton className="h-20 w-full" /> : null}
        {isError ? (
          <LoadError message={m.booking_load_error()} onRetry={() => void refetch()} />
        ) : null}
        {data && isSelectedToday && !isSelectedFree ? (
          <p className="text-sm text-warning-muted-foreground">{m.scheduling_time_not_free()}</p>
        ) : null}
        {data && times.length > 0 ? (
          <fieldset
            className="grid max-h-40 grid-cols-4 gap-2 overflow-y-auto p-1 sm:grid-cols-6"
            aria-label={m.scheduling_free_times()}
          >
            {times.map((time) => {
              const isSelected = new Date(time).getTime() === selected;
              return (
                <Button
                  key={time}
                  type="button"
                  size="sm"
                  variant={isSelected ? "default" : "outline"}
                  aria-pressed={isSelected}
                  onClick={() => onChange(time)}
                >
                  {formatZoned(time, "HH:mm", timeZone)}
                </Button>
              );
            })}
          </fieldset>
        ) : null}
        {data && times.length === 0 ? (
          <NoFreeTimes nextDay={nextDay} onDateChange={onDateChange} />
        ) : null}
      </div>
    </div>
  );
}

/** Offers the next day that still has a free time. */
function NoFreeTimes({
  nextDay,
  onDateChange,
}: Readonly<{ nextDay: string | null; onDateChange: (date: string) => void }>) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
      <p>{nextDay ? m.scheduling_no_free_times() : m.scheduling_no_free_times_soon()}</p>
      {nextDay ? (
        <Button type="button" size="sm" variant="outline" onClick={() => onDateChange(nextDay)}>
          {m.scheduling_next_free_day({ date: formatDay(nextDay, "EEE d MMM") })}
        </Button>
      ) : null}
    </div>
  );
}
