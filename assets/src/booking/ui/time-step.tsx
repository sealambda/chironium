import { useQuery } from "@tanstack/react-query";
import { addDays, parseISO } from "date-fns";
import { useState } from "react";

import { type BookingService, fetchTimes, type TimeOption } from "@/booking/api/booking-api";
import { timesByDay } from "@/booking/model/times";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { toDateInput, todayDateInput } from "@/shared/utils/date-time-input";
import { formatDay } from "@/shared/utils/zoned-format";

import { TimeButton } from "./time-button";

const WINDOW_DAYS = 28;

interface TimeStepProps {
  organization: string;
  service: BookingService;
  scheduleId: string | null;
  timeZone: string;
  onPick: (time: TimeOption) => void;
}

/** Days with free times, four weeks at a time. Days without any are left out. */
export function TimeStep({
  organization,
  service,
  scheduleId,
  timeZone,
  onPick,
}: Readonly<TimeStepProps>) {
  const [offset, setOffset] = useState(0);
  const [chosenDay, setChosenDay] = useState<string | null>(null);
  const start = parseISO(todayDateInput(timeZone));
  const from = toDateInput(addDays(start, offset));
  const to = toDateInput(addDays(start, offset + WINDOW_DAYS - 1));

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["times", organization, service.id, scheduleId, from],
    queryFn: () => fetchTimes({ organization, service, scheduleId, from, to }),
    staleTime: 0,
  });

  // Sessions come all at once; free times come a few weeks at a time.
  const canPage = !service.group;
  const hasLater = canPage && offset + WINDOW_DAYS <= service.horizonDays;
  const days = timesByDay(data ?? [], timeZone);
  const day = chosenDay && days.has(chosenDay) ? chosenDay : [...days.keys()][0];
  const page = (next: number) => {
    setOffset(next);
    setChosenDay(null);
  };

  if (isLoading) {
    return <Skeleton className="h-40 w-full" />;
  }
  if (isError) {
    return (
      <div className="flex flex-col items-start gap-2" role="alert">
        <p>{m.booking_load_error()}</p>
        <Button variant="outline" onClick={() => void refetch()}>
          {m.booking_retry()}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {day ? null : <p className="text-muted-foreground">{m.booking_no_times()}</p>}
      <fieldset className="flex gap-2 overflow-x-auto p-1" aria-label={m.booking_day()}>
        {[...days.keys()].map((option) => (
          <Button
            key={option}
            variant={option === day ? "default" : "outline"}
            aria-pressed={option === day}
            onClick={() => setChosenDay(option)}
          >
            {formatDay(option, "EEE d MMM")}
          </Button>
        ))}
      </fieldset>
      {day ? (
        <fieldset
          className={
            service.group ? "flex flex-col gap-2" : "grid grid-cols-3 gap-2 sm:grid-cols-5"
          }
          aria-label={m.booking_times()}
        >
          {days.get(day)?.map((time) => (
            <TimeButton
              key={time.sessionId ?? time.startsAt}
              time={time}
              timeZone={timeZone}
              pattern="HH:mm"
              onPick={onPick}
            />
          ))}
        </fieldset>
      ) : null}
      {canPage ? (
        <div className="flex justify-between">
          <Button
            variant="ghost"
            size="sm"
            disabled={offset === 0}
            onClick={() => page(offset - WINDOW_DAYS)}
          >
            {m.booking_earlier()}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!hasLater}
            onClick={() => page(offset + WINDOW_DAYS)}
          >
            {m.booking_later()}
          </Button>
        </div>
      ) : null}
      <p className="text-sm text-muted-foreground">{m.booking_timezone({ timezone: timeZone })}</p>
    </div>
  );
}
