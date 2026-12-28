import { useEffect, useRef } from "react";

import type { CalendarEntry } from "@/features/scheduling/api/calendar-api";
import type { Closure } from "@/features/scheduling/api/closures-api";
import type { Schedule } from "@/features/scheduling/api/setup-api";
import {
  type Block,
  blockOn,
  closuresOn,
  entriesOn,
  freeBlocks,
  openBlocks,
  slots,
  visibleHours,
} from "@/features/scheduling/model/calendar";
import { clockLabel, gridMinute, toClock } from "@/features/scheduling/model/calendar-clock";
import type { Opening, Openings } from "@/features/scheduling/model/calendar-openings";
import { entryDetails, entryLabel } from "@/features/scheduling/model/entry-label";
import * as m from "@/paraglide/messages";
import { isoToDateTimeInputParts } from "@/shared/utils/date-time-input";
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
  byDay: Openings;
  onBook: (schedule: Schedule, opening: Opening) => void;
  onOpen: (appointmentId: string) => void;
}

/** Days or schedules side by side, with free time to click. */
export function CalendarGrid({
  columns,
  entries,
  closures,
  timeZone,
  onBook,
  byDay,
  onOpen,
}: Readonly<CalendarGridProps>) {
  const header = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDivElement>(null);
  const instant = new Date().toISOString();
  const now = isoToDateTimeInputParts(instant, timeZone);
  const minute = gridMinute(now.date, now.time, timeZone, instant);
  const hours = visibleHours(
    columns.flatMap(({ date, schedule }) => openBlocks({ date, schedule, closures, timeZone })),
    columns.flatMap(({ date, schedule }) =>
      entriesOn({ date, schedule, entries, timeZone }).map((entry) =>
        blockOn(date, entry, timeZone),
      ),
    ),
  );
  const todayIndex = columns.findIndex((column) => column.date === now.date);
  const visibleToday = todayIndex >= 0 && minute >= hours.from * 60 && minute < hours.to * 60;
  // Only reposition on entering today. A background refresh must not interrupt browsing.
  useEffect(() => {
    const marker = current.current;
    if (!visibleToday || !marker) {
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting && entry.boundingClientRect.top > 0) {
        marker.scrollIntoView({ block: "center", inline: "nearest" });
      }
      observer.disconnect();
    });
    observer.observe(marker);
    return () => observer.disconnect();
  }, [visibleToday]);
  const rows = Array.from({ length: hours.to - hours.from }, (_, index) => hours.from + index);
  const first = hours.from * 60;
  const total = rows.length * 60;
  // The position depends on the time, so it can't be a utility class.
  const position = ({ start, end }: Block) => ({
    top: `${((start - first) / total) * 100}%`,
    height: `${((end - start) / total) * 100}%`,
  });

  return (
    <div className="hidden min-w-0 rounded-xl border bg-card lg:block" data-testid="calendar-grid">
      {/* The date controls occupy a second row below xl. Keep the column headings below the pinned toolbar. */}
      {columns.length > 1 ? (
        <div
          ref={header}
          className="sticky top-69 z-20 flex overflow-hidden rounded-t-xl border-b bg-card xl:top-57"
        >
          <div className="sticky start-0 z-10 w-14 shrink-0 border-e bg-card" />
          {columns.map(({ date, title, schedule }) => (
            <h2
              key={schedule.id + date}
              title={title}
              className={cn(
                "h-10 min-w-20 flex-1 truncate border-e border-border px-1 text-center text-sm leading-10 font-medium last:border-e-0",
                date === now.date && "border-b-2 border-b-primary text-primary",
                columns.length > 7 && "min-w-36",
              )}
            >
              {title}
            </h2>
          ))}
        </div>
      ) : null}
      <div
        className="flex w-full overflow-x-auto rounded-b-xl"
        onScroll={(event) => {
          if (header.current) {
            header.current.scrollLeft = event.currentTarget.scrollLeft;
          }
        }}
      >
        <div className="sticky start-0 z-10 w-14 shrink-0 border-e bg-card">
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
              className={cn(
                "min-w-20 flex-1 border-e last:border-e-0",
                columns.length > 7 && "min-w-36",
              )}
            >
              <div className="relative overflow-hidden bg-foreground/5">
                {rows.map((hour) => (
                  <div key={hour} className="h-20 border-b border-foreground/15" />
                ))}
                {closuresOn(day)
                  .filter((c) => c.start < first + total && c.end > first)
                  .map((c) => (
                    <div
                      key={c.start}
                      className="absolute inset-x-0 overflow-hidden bg-foreground/10 p-1 text-xs font-medium"
                      style={position({
                        start: Math.max(c.start, first),
                        end: Math.min(c.end, first + total),
                      })}
                      title={c.reason ?? m.scheduling_closed()}
                    >
                      {c.reason || m.scheduling_closed()}
                    </div>
                  ))}
                {slots(free, byDay.get(`${schedule.id}:${date}`) ?? []).map((slot) => (
                  <FreeSlot
                    key={slot.opening.startsAt}
                    slot={slot}
                    time={clockLabel(date, slot.start, timeZone)}
                    style={position(slot)}
                    title={title}
                    onBook={() => onBook(schedule, slot.opening)}
                  />
                ))}
                {date === now.date && minute >= first && minute < first + total ? (
                  <div
                    aria-hidden
                    ref={schedule.id === columns[todayIndex]?.schedule.id ? current : undefined}
                    title={m.scheduling_go_now()}
                    className="pointer-events-none absolute inset-x-0 h-0.5 bg-primary before:absolute before:start-0 before:top-1/2 before:z-1 before:size-2 before:-translate-y-1/2 before:rounded-full before:bg-primary"
                    style={{ top: position({ start: minute, end: minute }).top }}
                  />
                ) : null}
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
  time: string;
  style: { top: string; height: string };
  title: string;
  onBook: () => void;
}

function FreeSlot({ slot, style, title, time, onBook }: Readonly<FreeSlotProps>) {
  return (
    <button
      type="button"
      style={style}
      aria-label={m.scheduling_book_slot({ time, name: title })}
      className={cn(
        "group absolute inset-x-0 cursor-pointer scroll-mt-80 bg-card px-1 text-start text-xs text-primary outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset xl:scroll-mt-72",
        slot.start % 60 === 0
          ? "border-t border-border"
          : "border-t border-dashed border-border/50",
      )}
      onClick={onBook}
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
        className="absolute inset-x-1 overflow-hidden rounded-md border border-foreground/30 bg-muted px-2 py-0.5 text-xs text-muted-foreground"
        data-testid="calendar-busy"
      >
        {m.scheduling_busy()}
      </div>
    );
  }

  const block = blockOn(date, appointment, timeZone);
  const full =
    appointment.status !== "FULFILLED" &&
    appointment.places > 1 &&
    appointment.placesTaken >= appointment.places;
  const appointmentColors =
    appointment.status === "FULFILLED"
      ? "border-success/30 bg-success-muted text-success-muted-foreground"
      : "border-info/30 bg-info-muted text-info-muted-foreground hover:border-info";
  const details = entryDetails(appointment);
  const label = entryLabel(entry);
  const range = `${clockLabel(date, block.start, timeZone)}–${clockLabel(date, block.end, timeZone)}`;
  return (
    <>
      <div
        style={position(taken)}
        className="absolute inset-x-1 rounded-md border border-dashed border-warning bg-warning-muted"
        title={m.scheduling_buffer()}
      />
      <button
        type="button"
        style={position(block)}
        title={[range, label, details].filter(Boolean).join(" · ")}
        onClick={() => onOpen(entry.appointmentId)}
        className={cn(
          "absolute inset-x-1 cursor-pointer scroll-mt-80 overflow-hidden rounded-md border px-2 py-0.5 text-start text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring xl:scroll-mt-72",
          full
            ? "border-warning/50 bg-warning-muted text-warning-muted-foreground"
            : appointmentColors,
        )}
        data-testid="calendar-entry"
      >
        <span
          className={cn(
            "font-semibold",
            block.end - block.start >= 50 ? "line-clamp-2" : "block truncate",
          )}
        >
          {label}
        </span>
        {block.end - block.start >= 25 ? (
          <span className="block truncate tracking-tight tabular-nums">{range}</span>
        ) : null}
        {details && block.end - block.start >= 50 ? (
          <span className="block truncate">{details}</span>
        ) : null}
      </button>
    </>
  );
}
