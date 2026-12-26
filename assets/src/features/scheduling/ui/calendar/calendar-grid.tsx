import type { CalendarEntry, Closure, Schedule } from "@/features/scheduling/api/scheduling-api";
import {
  type Block,
  blockOn,
  entriesOn,
  freeBlocks,
  instantAt,
  openBlocks,
  slots,
  toClock,
  visibleHours,
} from "@/features/scheduling/model/calendar";
import { entryLabel } from "@/features/scheduling/model/entry-label";
import * as m from "@/paraglide/messages";
import { cn } from "@/shared/utils/utils";

/** One schedule on one day. */
export interface CalendarColumn {
  title: string;
  date: string;
  schedule: Schedule;
}

interface CalendarGridProps {
  columns: CalendarColumn[];
  entries: CalendarEntry[];
  closures: Closure[];
  timeZone: string;
  onBook: (schedule: Schedule, startsAt: string) => void;
  onOpen: (appointmentId: string) => void;
}

/** Days or schedules side by side, with free time to click. */
export function CalendarGrid({
  columns,
  entries,
  closures,
  timeZone,
  onBook,
  onOpen,
}: Readonly<CalendarGridProps>) {
  const hours = visibleHours(
    columns.flatMap(({ date, schedule }) => openBlocks({ date, schedule, closures, timeZone })),
    columns.flatMap(({ date, schedule }) =>
      entriesOn({ date, schedule, entries, timeZone }).map((entry) =>
        blockOn(date, entry, timeZone),
      ),
    ),
  );
  const rows = Array.from({ length: hours.to - hours.from }, (_, index) => hours.from + index);
  const first = hours.from * 60;
  const total = rows.length * 60;
  // The position depends on the time, so it can't be a utility class.
  const position = ({ start, end }: Block) => ({
    top: `${((start - first) / total) * 100}%`,
    height: `${((end - start) / total) * 100}%`,
  });

  return (
    <div
      className="hidden overflow-x-auto rounded-xl border bg-card lg:block"
      data-testid="calendar-grid"
    >
      <div className="flex min-w-max">
        <div className="w-16 shrink-0 border-e pt-10">
          {rows.map((hour) => (
            <div key={hour} className="h-20 pe-2 text-end text-xs text-muted-foreground">
              {toClock(hour * 60)}
            </div>
          ))}
        </div>
        {columns.map(({ title, date, schedule }) => {
          const day = { date, schedule, entries, closures, timeZone };
          const free = freeBlocks(day).map(({ start, end }) => ({
            start: Math.max(start, first),
            end: Math.min(end, first + total),
          }));
          return (
            <section
              key={`${schedule.id}-${date}`}
              aria-label={title}
              className="min-w-32 flex-1 border-e last:border-e-0"
            >
              <h2 className="flex h-10 items-center justify-center truncate border-b px-2 text-sm font-medium">
                {title}
              </h2>
              {/* Closed time stays grey: only open time gets a lighter background. */}
              <div className="relative bg-muted/60">
                {rows.map((hour) => (
                  <div key={hour} className="h-20 border-b border-border/60" />
                ))}
                {slots(free).map((slot) => (
                  <FreeSlot
                    key={slot.start}
                    slot={slot}
                    style={position(slot)}
                    title={title}
                    startsAt={instantAt(date, slot.start, timeZone)}
                    onBook={schedule.manageable ? (at) => onBook(schedule, at) : undefined}
                  />
                ))}
                {entriesOn(day).map((entry) => (
                  <Entry
                    key={entry.id}
                    entry={entry}
                    date={date}
                    timeZone={timeZone}
                    position={position}
                    onOpen={onOpen}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

interface FreeSlotProps {
  slot: Block;
  style: { top: string; height: string };
  title: string;
  startsAt: string;
  onBook: ((startsAt: string) => void) | undefined;
}

function FreeSlot({ slot, style, title, startsAt, onBook }: Readonly<FreeSlotProps>) {
  if (!onBook || new Date(startsAt).getTime() < Date.now()) {
    return <div className="absolute inset-x-0 bg-card" style={style} />;
  }
  const time = toClock(slot.start);
  return (
    <button
      type="button"
      style={style}
      aria-label={m.scheduling_book_slot({ time, name: title })}
      className="group absolute inset-x-0 cursor-pointer bg-card px-2 text-start text-xs text-primary outline-none hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      onClick={() => onBook(startsAt)}
    >
      <span className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
        {m.scheduling_book_at({ time })}
      </span>
    </button>
  );
}

interface EntryProps {
  entry: CalendarEntry;
  date: string;
  timeZone: string;
  position: (block: Block) => { top: string; height: string };
  onOpen: (appointmentId: string) => void;
}

/** An appointment, with its setup and cleanup in a lighter color around it. */
function Entry({ entry, date, timeZone, position, onOpen }: Readonly<EntryProps>) {
  const taken = blockOn(date, entry, timeZone);
  const { appointment } = entry;
  if (!appointment) {
    return (
      <div
        style={position(taken)}
        className="absolute inset-x-1 overflow-hidden rounded-md border bg-muted px-2 py-0.5 text-xs text-muted-foreground"
        data-testid="calendar-busy"
      >
        {m.scheduling_busy()}
      </div>
    );
  }

  const block = blockOn(date, appointment, timeZone);
  return (
    <>
      <div
        style={position(taken)}
        className="absolute inset-x-1 rounded-md border border-dashed border-primary/40 bg-primary/5"
        title={m.scheduling_buffer()}
      />
      <button
        type="button"
        style={position(block)}
        onClick={() => onOpen(entry.appointmentId)}
        className={cn(
          "absolute inset-x-1 cursor-pointer overflow-hidden rounded-md border px-2 py-0.5 text-start text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
          appointment.status === "FULFILLED"
            ? "border-success/30 bg-success-muted text-success-muted-foreground"
            : "border-info/30 bg-info-muted text-info-muted-foreground hover:border-info",
        )}
        data-testid="calendar-entry"
      >
        <span className="block font-medium">{toClock(block.start)}</span>
        <span className="block truncate">{entryLabel(entry)}</span>
      </button>
    </>
  );
}
