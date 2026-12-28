import { useQuery } from "@tanstack/react-query";
import { addDays, differenceInCalendarDays, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { type BookingService, fetchTimes, type TimeOption } from "@/booking/api/booking-api";
import { timesByDay } from "@/booking/model/times";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";
import { isoToDateInput, toDateInput, todayDateInput } from "@/shared/utils/date-time-input";
import { formatDay } from "@/shared/utils/zoned-format";

import { TimeButton } from "./time-button";

const WINDOW_DAYS = 28;

interface TimeStepProps {
  organization: string;
  previous: string | null;
  service: BookingService;
  scheduleId: string | null;
  timeZone: string;
  onPick: (time: TimeOption) => void;
}

/** Days with free times, four weeks at a time. Days without any are left out. */
export function TimeStep({
  organization,
  previous,
  service,
  scheduleId,
  timeZone,
  onPick,
}: Readonly<TimeStepProps>) {
  const start = parseISO(todayDateInput(timeZone));
  const initial = previous ? isoToDateInput(previous, timeZone) : null;
  const [offset, setOffset] = useState(() =>
    initial && !service.group
      ? Math.max(
          0,
          Math.floor(differenceInCalendarDays(parseISO(initial), start) / WINDOW_DAYS) *
            WINDOW_DAYS,
        )
      : 0,
  );
  const [chosenDay, setChosenDay] = useState(initial);
  const from = toDateInput(addDays(start, offset));
  const to = toDateInput(addDays(start, Math.min(service.horizonDays, offset + WINDOW_DAYS - 1)));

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
      <p className="text-sm text-muted-foreground">{m.booking_timezone({ timezone: timeZone })}</p>
      {canPage ? (
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={m.booking_earlier()}
            disabled={offset === 0}
            onClick={() => page(offset - WINDOW_DAYS)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <p className="text-center text-sm font-medium text-balance">
            <span className="whitespace-nowrap">{formatDay(from, "d MMM yyyy")}</span>
            {" – "}
            <span className="whitespace-nowrap">{formatDay(to, "d MMM yyyy")}</span>
          </p>
          <Button
            variant="outline"
            size="icon"
            aria-label={m.booking_later()}
            disabled={!hasLater}
            onClick={() => page(offset + WINDOW_DAYS)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      ) : null}
      <fieldset
        className="grid grid-cols-4 gap-1 sm:grid-cols-5 sm:gap-2"
        aria-label={m.booking_day()}
      >
        {[...days.keys()].map((option) => (
          <Button
            key={option}
            className="h-auto flex-col gap-0 px-1 py-2"
            variant={option === day ? "default" : "outline"}
            aria-pressed={option === day}
            onClick={() => setChosenDay(option)}
          >
            <span className="text-xs">{formatDay(option, "EEE")}</span>
            {formatDay(option, "d MMM")}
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
          <legend className="mb-2 text-sm font-medium">{formatDay(day, "EEEE d MMM yyyy")}</legend>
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
    </div>
  );
}
