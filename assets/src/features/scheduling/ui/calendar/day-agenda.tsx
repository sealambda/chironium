import type { CalendarEntry } from "@/features/scheduling/api/calendar-api";
import type { Closure } from "@/features/scheduling/api/closures-api";
import type { Schedule } from "@/features/scheduling/api/setup-api";
import { agenda, closuresOn, DAY_MINUTES } from "@/features/scheduling/model/calendar";
import { clockLabel, instantAt } from "@/features/scheduling/model/calendar-clock";
import type { Opening, Openings } from "@/features/scheduling/model/calendar-openings";
import { entryDetails, entryLabel } from "@/features/scheduling/model/entry-label";
import { freePeriod } from "@/features/scheduling/model/free-period";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";

interface DayAgendaProps {
  schedule: Schedule;
  date: string;
  entries: CalendarEntry[];
  closures: Closure[];
  timeZone: string;
  byDay: Openings;
  loading: boolean;
  failed: boolean;
  onBook: (schedule: Schedule, opening: Opening) => void;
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
  byDay,
  loading,
  failed,
  onOpen,
}: Readonly<DayAgendaProps>) {
  const openings = byDay.get(`${schedule.id}:${date}`) ?? [];
  const label = (minute: number) => clockLabel(date, minute, timeZone);
  const items = agenda({ schedule, date, entries, closures, timeZone });
  const closed = closuresOn({ date, schedule, closures, timeZone });
  if (items.length === 0 && !closed.length) {
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground lg:hidden">
        {m.scheduling_day_closed()}
      </p>
    );
  }

  return (
    <>
      {closed.map((c) => (
        <p key={c.start} className="rounded-lg bg-muted p-3 text-sm lg:hidden">
          {m.scheduling_closed()} · {freePeriod(c, label)} {c.reason}
        </p>
      ))}
      {loading ? (
        <p className="text-sm text-muted-foreground lg:hidden">{m.common_loading()}</p>
      ) : null}
      {!loading && !failed && schedule.manageable && !openings.length ? (
        <p className="text-sm text-muted-foreground lg:hidden">{m.scheduling_no_free_times()}</p>
      ) : null}
      <ol className="flex flex-col gap-2 lg:hidden" data-testid="day-agenda">
        {items.map((item) => {
          const { start, end } = item.block;
          const range = `${label(start)}–${label(end)}`;
          if (item.type === "entry") {
            const { appointment, appointmentId } = item.entry;
            return (
              <li key={`entry-${start}`}>
                <button
                  type="button"
                  disabled={!appointment}
                  onClick={() => onOpen(appointmentId)}
                  className="flex w-full flex-col items-start gap-1 rounded-xl border bg-card px-4 py-3 text-start disabled:bg-muted disabled:text-muted-foreground sm:flex-row sm:items-baseline sm:gap-3"
                >
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {range}
                  </span>
                  <span className="min-w-0 font-medium break-words">{entryLabel(item.entry)}</span>
                  <span className="text-sm text-muted-foreground sm:ms-auto">
                    {entryDetails(appointment)}
                  </span>
                </button>
              </li>
            );
          }

          // "24:00" is not a time on this date, so a whole day counts until its last minute.
          const lastMinute = instantAt(date, Math.min(end, DAY_MINUTES - 1), timeZone);
          const isPast = new Date(lastMinute).getTime() < Date.now();
          const opening = openings.find((o) => o.minute >= start && o.minute < end);
          if (schedule.manageable && !opening) {
            return null;
          }
          return (
            <li
              key={`free-${start}`}
              className="flex items-center gap-3 rounded-xl border border-dashed px-4 py-2"
            >
              <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                {freePeriod({ start: opening?.minute ?? start, end }, label)}
              </span>
              <span className="text-sm text-muted-foreground">
                {isPast ? m.scheduling_free_past() : m.scheduling_free()}
              </span>
              {opening && !isPast ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="ms-auto"
                  onClick={() => onBook(schedule, opening)}
                >
                  {m.scheduling_book()}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ol>
    </>
  );
}
