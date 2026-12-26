import type { CalendarEntry, Closure, Schedule } from "@/features/scheduling/api/scheduling-api";
import { agenda, DAY_MINUTES, instantAt, toClock } from "@/features/scheduling/model/calendar";
import { entryLabel } from "@/features/scheduling/model/entry-label";
import { freePeriod } from "@/features/scheduling/model/free-period";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";

interface DayAgendaProps {
  schedule: Schedule;
  date: string;
  entries: CalendarEntry[];
  closures: Closure[];
  timeZone: string;
  onBook: (schedule: Schedule, startsAt: string) => void;
  onOpen: (appointmentId: string) => void;
}

/** One schedule's day as a list, for phones. */
export function DayAgenda({
  schedule,
  date,
  entries,
  closures,
  timeZone,
  onBook,
  onOpen,
}: Readonly<DayAgendaProps>) {
  const items = agenda({ schedule, date, entries, closures, timeZone });
  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground lg:hidden">
        {m.scheduling_day_closed()}
      </p>
    );
  }

  return (
    <ol className="flex flex-col gap-2 lg:hidden" data-testid="day-agenda">
      {items.map((item) => {
        const { start, end } = item.block;
        const range = `${toClock(start)}–${toClock(end)}`;
        if (item.type === "entry") {
          const { appointment, appointmentId } = item.entry;
          return (
            <li key={`entry-${start}`}>
              <button
                type="button"
                disabled={!appointment}
                onClick={() => onOpen(appointmentId)}
                className="flex w-full items-baseline gap-3 rounded-xl border bg-card px-4 py-3 text-start disabled:bg-muted disabled:text-muted-foreground"
              >
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{range}</span>
                <span className="min-w-0 truncate font-medium">{entryLabel(item.entry)}</span>
              </button>
            </li>
          );
        }

        // "24:00" is not a time on this date, so a whole day counts until its last minute.
        const lastMinute = instantAt(date, Math.min(end, DAY_MINUTES - 1), timeZone);
        const isPast = new Date(lastMinute).getTime() < Date.now();
        const startsAt = instantAt(date, start, timeZone);
        return (
          <li
            key={`free-${start}`}
            className="flex items-center gap-3 rounded-xl border border-dashed px-4 py-2"
          >
            <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
              {freePeriod(item.block)}
            </span>
            <span className="text-sm text-muted-foreground">
              {isPast ? m.scheduling_free_past() : m.scheduling_free()}
            </span>
            {schedule.manageable && !isPast ? (
              <Button
                size="sm"
                variant="outline"
                className="ms-auto"
                onClick={() => onBook(schedule, startsAt)}
              >
                {m.scheduling_book()}
              </Button>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
