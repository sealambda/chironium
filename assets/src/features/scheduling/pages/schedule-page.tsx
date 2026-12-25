import { useNavigate } from "@tanstack/react-router";
import { addDays, parseISO, startOfISOWeek } from "date-fns";
import { CalendarDays, CalendarOff, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";

import type { Schedule, SchedulingSetup } from "@/features/scheduling/api/scheduling-api";
import {
  useCalendar,
  useSchedulingOrg,
  useSchedulingSetup,
} from "@/features/scheduling/hooks/use-scheduling";
import { byName, scheduleName } from "@/features/scheduling/model/schedules";
import { AppointmentDialog } from "@/features/scheduling/ui/appointment/appointment-dialog";
import {
  BookAppointmentDialog,
  type BookingDraft,
} from "@/features/scheduling/ui/booking/book-appointment-dialog";
import { type CalendarColumn, CalendarGrid } from "@/features/scheduling/ui/calendar/calendar-grid";
import { DayAgenda } from "@/features/scheduling/ui/calendar/day-agenda";
import { OrphanedWarning } from "@/features/scheduling/ui/calendar/orphaned-warning";
import { LoadError } from "@/features/scheduling/ui/load-error";
import { OptionSelect } from "@/features/scheduling/ui/option-select";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { Loading } from "@/shared/ui/loading";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";
import {
  laterDate,
  toDateInput,
  toDateTimeStart,
  todayDateInput,
} from "@/shared/utils/date-time-input";
import { cn } from "@/shared/utils/utils";
import { formatDay } from "@/shared/utils/zoned-format";

type View = "day" | "week";
type Group = "staff" | "rooms";

const shift = (date: string, days: number) => toDateInput(addDays(parseISO(date), days));

function isReady({ services, schedules }: SchedulingSetup): boolean {
  return (
    services.length > 0 &&
    schedules.some((schedule) => schedule.kind === "STAFF" && schedule.workingHours.length > 0)
  );
}

export function SchedulePage() {
  const { enabled } = useSchedulingOrg();
  const { data: setup, isError, refetch } = useSchedulingSetup();
  const navigate = useNavigate();

  if (!enabled) {
    return (
      <EmptyState
        className="mt-7"
        icon={CalendarOff}
        title={m.scheduling_off_title()}
        description={m.scheduling_off_desc()}
      />
    );
  }
  if (!setup) {
    return isError ? (
      <div className="pt-7">
        <LoadError message={m.scheduling_calendar_load_error()} onRetry={() => void refetch()} />
      </div>
    ) : (
      <Loading />
    );
  }

  return (
    <div className="flex flex-col gap-4 pt-7 pb-10">
      <h1 className="text-2xl font-bold tracking-wide text-foreground uppercase">
        {m.nav_schedule()}
      </h1>
      {isReady(setup) ? (
        <ScheduleView setup={setup} />
      ) : (
        <EmptyState
          icon={CalendarDays}
          title={m.scheduling_setup_title()}
          description={m.scheduling_setup_desc()}
          actions={[
            {
              label: m.scheduling_setup_action(),
              onAction: () => void navigate({ to: "/settings" }),
            },
          ]}
        />
      )}
    </div>
  );
}

function ScheduleView({ setup }: Readonly<{ setup: SchedulingSetup }>) {
  const { timeZone } = useSchedulingOrg();
  const today = todayDateInput(timeZone);
  const [date, setDate] = useState(today);
  const [view, setView] = useState<View>("day");
  const [group, setGroup] = useState<Group>("staff");
  const [scheduleId, setScheduleId] = useState("");
  const [draft, setDraft] = useState<BookingDraft | null>(null);
  const [appointmentId, setAppointmentId] = useState<string | null>(null);

  const schedules = setup.schedules
    .filter((schedule) => (group === "staff") === (schedule.kind === "STAFF"))
    // Former practitioners have no free time; their appointments are listed in the warning.
    .filter((schedule) => schedule.bookable)
    .sort(byName);
  // Practitioners start on their own schedule.
  const selected =
    schedules.find((schedule) => schedule.id === scheduleId) ??
    schedules.find((schedule) => schedule.manageable) ??
    schedules[0];

  const monday = toDateInput(startOfISOWeek(parseISO(date)));
  // Phones always show a single day, which is part of the same week.
  const firstDay = view === "week" ? monday : date;
  const lastDay = view === "week" ? shift(monday, 6) : date;
  const columns = buildColumns(view, date, monday, schedules, selected);
  const canBook = setup.schedules.some(
    (schedule) => schedule.kind === "STAFF" && schedule.manageable && schedule.bookable,
  );
  return (
    <>
      <OrphanedWarning onOpen={setAppointmentId} />

      <div className="flex flex-wrap items-center gap-2">
        <DateNavigation date={date} today={today} view={view} monday={monday} onChange={setDate} />
        <ToggleGroup
          size="sm"
          className="hidden w-40 lg:flex"
          value={view}
          onValueChange={(next) => setView(next as View)}
        >
          <ToggleGroupItem value="day">{m.scheduling_day()}</ToggleGroupItem>
          <ToggleGroupItem value="week">{m.scheduling_week()}</ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup
          size="sm"
          className="w-full lg:w-56"
          value={group}
          onValueChange={(next) => setGroup(next as Group)}
        >
          <ToggleGroupItem value="staff">{m.scheduling_practitioners()}</ToggleGroupItem>
          <ToggleGroupItem value="rooms">{m.scheduling_rooms()}</ToggleGroupItem>
        </ToggleGroup>
        {selected ? (
          <div className={cn("w-full lg:w-56", view === "day" && "lg:hidden")}>
            <OptionSelect
              label={m.scheduling_shown_schedule()}
              value={selected.id}
              options={schedules.map((schedule) => ({
                value: schedule.id,
                label: scheduleName(schedule),
              }))}
              onChange={setScheduleId}
            />
          </div>
        ) : null}
        {canBook ? (
          <Button
            className="w-full lg:ms-auto lg:w-auto"
            onClick={() => setDraft({ date: laterDate(date, today) })}
          >
            <Plus aria-hidden />
            {m.scheduling_book()}
          </Button>
        ) : null}
      </div>

      {selected ? (
        <CalendarSection
          columns={columns}
          selected={selected}
          date={date}
          from={toDateTimeStart(firstDay, timeZone) ?? ""}
          to={toDateTimeStart(shift(lastDay, 1), timeZone) ?? ""}
          onBook={(schedule, startsAt) => setDraft({ scheduleId: schedule.id, startsAt })}
          onOpen={setAppointmentId}
        />
      ) : (
        <EmptyState icon={CalendarDays} title={m.scheduling_no_rooms()} />
      )}

      {draft ? (
        <BookAppointmentDialog setup={setup} draft={draft} onClose={() => setDraft(null)} />
      ) : null}
      {appointmentId ? (
        <AppointmentDialog
          appointmentId={appointmentId}
          setup={setup}
          onClose={() => setAppointmentId(null)}
        />
      ) : null}
    </>
  );
}

interface CalendarSectionProps {
  columns: CalendarColumn[];
  selected: Schedule;
  date: string;
  from: string;
  to: string;
  onBook: (schedule: Schedule, startsAt: string) => void;
  onOpen: (appointmentId: string) => void;
}

/** The calendar once its appointments are known: without them, every time would look free. */
function CalendarSection({
  columns,
  selected,
  date,
  from,
  to,
  onBook,
  onOpen,
}: Readonly<CalendarSectionProps>) {
  const { timeZone } = useSchedulingOrg();
  const { data, isError, refetch } = useCalendar(from, to);
  const calendar = { timeZone, onBook, onOpen };

  return (
    <>
      {isError ? (
        <LoadError message={m.scheduling_calendar_load_error()} onRetry={() => void refetch()} />
      ) : null}
      {data || isError ? null : <Loading />}
      {data ? (
        <>
          <CalendarGrid columns={columns} {...data} {...calendar} />
          <DayAgenda schedule={selected} date={date} {...data} {...calendar} />
          {columns.some(({ schedule }) => schedule.manageable) ? (
            <p className="hidden text-sm text-muted-foreground lg:block">{m.scheduling_hint()}</p>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function buildColumns(
  view: View,
  date: string,
  monday: string,
  schedules: Schedule[],
  selected: Schedule | undefined,
): CalendarColumn[] {
  if (view === "day") {
    return schedules.map((schedule) => ({ title: scheduleName(schedule), date, schedule }));
  }
  if (!selected) {
    return [];
  }
  return Array.from({ length: 7 }, (_, index) => {
    const day = shift(monday, index);
    return { title: formatDay(day, "EEE d MMM"), date: day, schedule: selected };
  });
}

interface DateNavigationProps {
  date: string;
  today: string;
  view: View;
  monday: string;
  onChange: (date: string) => void;
}

function DateNavigation({ date, today, view, monday, onChange }: Readonly<DateNavigationProps>) {
  const step = view === "week" ? 7 : 1;
  return (
    <div className="flex w-full items-center gap-1 lg:w-auto">
      <Button
        size="icon"
        variant="outline"
        aria-label={m.scheduling_previous()}
        onClick={() => onChange(shift(date, -step))}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <Button variant="outline" disabled={date === today} onClick={() => onChange(today)}>
        {m.scheduling_today()}
      </Button>
      <Button
        size="icon"
        variant="outline"
        aria-label={m.scheduling_next()}
        onClick={() => onChange(shift(date, step))}
      >
        <ChevronRight aria-hidden />
      </Button>
      <p className="ms-2 font-medium" data-testid="schedule-date">
        <span className={cn(view === "week" && "lg:hidden")}>
          {formatDay(date, "EEE d MMM yyyy")}
        </span>
        {view === "week" ? (
          <span className="hidden lg:inline">
            {formatDay(monday, "d MMM")} – {formatDay(shift(monday, 6), "d MMM yyyy")}
          </span>
        ) : null}
      </p>
    </div>
  );
}
