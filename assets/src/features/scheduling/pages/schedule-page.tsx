import { Navigate, useNavigate } from "@tanstack/react-router";
import { parseISO, startOfISOWeek } from "date-fns";
import { CalendarDays, Plus, Settings } from "lucide-react";
import { useState } from "react";

import type { Schedule, SchedulingSetup } from "@/features/scheduling/api/setup-api";
import { useCalendarPreferences } from "@/features/scheduling/hooks/use-calendar-preferences";
import { useCalendarTimes } from "@/features/scheduling/hooks/use-calendar-times";
import {
  useCalendar,
  useSchedulingOrg,
  useSchedulingSetup,
} from "@/features/scheduling/hooks/use-scheduling";
import type { Opening } from "@/features/scheduling/model/calendar-openings";
import { byName, scheduleName } from "@/features/scheduling/model/schedules";
import { AppointmentDialog } from "@/features/scheduling/ui/appointment/appointment-dialog";
import {
  BookAppointmentDialog,
  type BookingDraft,
} from "@/features/scheduling/ui/booking/book-appointment-dialog";
import { type CalendarColumn, CalendarGrid } from "@/features/scheduling/ui/calendar/calendar-grid";
import { DateNavigation, shift } from "@/features/scheduling/ui/calendar/date-navigation";
import { DayAgenda } from "@/features/scheduling/ui/calendar/day-agenda";
import { OrphanedWarning } from "@/features/scheduling/ui/calendar/orphaned-warning";
import { CalendarLegend, ScheduleFilter } from "@/features/scheduling/ui/calendar/schedule-filter";
import { LoadError } from "@/features/scheduling/ui/load-error";
import * as m from "@/paraglide/messages";
import { useCurrentUser } from "@/shared/session/use-current-user";
import { useOrg } from "@/shared/session/use-org";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { Loading } from "@/shared/ui/loading";
import { PageHeader } from "@/shared/ui/page-header";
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
function isReady({ services, schedules }: SchedulingSetup): boolean {
  return (
    services.length > 0 &&
    schedules.some(
      (schedule) =>
        schedule.kind === "STAFF" && schedule.bookable && schedule.workingHours.length > 0,
    )
  );
}

export function SchedulePage() {
  const { enabled } = useSchedulingOrg();
  const { data: setup, isError, refetch } = useSchedulingSetup();
  const navigate = useNavigate();
  const { selectedOrg, loading } = useOrg();
  const { user } = useCurrentUser();
  const manager = Boolean(
    user &&
      (selectedOrg?.ownerId === user.id ||
        selectedOrg?.organizationUsers.some(
          (member) => member.userId === user.id && member.role === "POWER_USER",
        )),
  );
  const openSettings = () => void navigate({ to: "/settings", search: { tab: "scheduling" } });

  if (loading) {
    return <Loading />;
  }
  if (!enabled) {
    return <Navigate to="/patients" replace />;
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

  const ready = isReady(setup);
  return (
    <div className="flex flex-col gap-4 pb-10">
      {ready ? null : (
        <div className="pt-7">
          <EmptyState
            icon={CalendarDays}
            title={m.scheduling_setup_title()}
            description={manager ? m.scheduling_setup_desc() : m.scheduling_staff_setup()}
            actions={
              manager
                ? [
                    {
                      label: m.scheduling_setup_action(),
                      onAction: openSettings,
                    },
                  ]
                : undefined
            }
          />
        </div>
      )}
      <ScheduleView
        key={[user?.id, selectedOrg?.id].join(":")}
        setup={setup}
        manager={manager}
        ready={ready}
        openSettings={openSettings}
      />
    </div>
  );
}

function ScheduleView({
  setup,
  manager,
  ready,
  openSettings,
}: Readonly<{
  setup: SchedulingSetup;
  manager: boolean;
  ready: boolean;
  openSettings: () => void;
}>) {
  const { timeZone } = useSchedulingOrg();
  const today = todayDateInput(timeZone);
  const [date, setDate] = useState(today);
  const { view, group, preference, update, select } = useCalendarPreferences(setup);
  const [draft, setDraft] = useState<BookingDraft | null>(null);
  const [appointmentId, setAppointmentId] = useState<string | null>(null);

  const schedules = setup.schedules
    .filter((schedule) => (group === "staff") === (schedule.kind === "STAFF"))
    // Former practitioners have no free time; their appointments are listed in the warning.
    .filter((schedule) => schedule.bookable)
    .sort(byName);
  const chosen = schedules.find((s) => s.id === preference);
  const selected = chosen ?? schedules.find((s) => s.manageable) ?? schedules[0];
  const all =
    view === "day" && schedules.length > 1 && (preference === "all" || (!chosen && manager));
  const hasResources = setup.schedules.some((s) => s.bookable && s.kind !== "STAFF");
  const monday = toDateInput(startOfISOWeek(parseISO(date)));
  const columns = buildColumns(view, date, monday, schedules, selected, all);
  const canBook =
    ready &&
    setup.schedules.some(
      (schedule) => schedule.kind === "STAFF" && schedule.manageable && schedule.bookable,
    );
  function book() {
    const staff = group === "staff" && !all ? chosen?.id : undefined;
    const resource = group === "resources" && !all ? selected?.id : undefined;
    setDraft({ date: laterDate(date, today), preferredStaffId: staff, scheduleId: resource });
  }
  return (
    <>
      <div className="flex flex-col gap-3 bg-background lg:sticky lg:top-16 lg:z-30 lg:gap-0">
        <PageHeader title={m.nav_schedule()}>
          {manager && ready ? (
            <Button
              size="icon"
              variant="outline"
              onClick={openSettings}
              aria-label={m.scheduling_settings_open()}
              title={m.scheduling_settings_open()}
            >
              <Settings aria-hidden />
            </Button>
          ) : null}
          {canBook ? (
            <Button disabled={!all && !selected?.manageable} onClick={book}>
              <Plus data-icon="inline-start" aria-hidden />
              {m.scheduling_book()}
            </Button>
          ) : null}
        </PageHeader>
        <div className="flex flex-col gap-2 lg:mt-3 lg:h-24 lg:justify-center lg:gap-2 xl:h-12 xl:flex-row xl:items-center xl:justify-between">
          <DateNavigation
            date={date}
            today={today}
            view={view}
            monday={monday}
            onChange={setDate}
          />
          <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
            <ToggleGroup
              aria-label={m.scheduling_calendar_view()}
              size="sm"
              className="hidden w-32 lg:flex"
              value={view}
              onValueChange={(next) => update({ view: next === "week" ? "week" : "day" })}
            >
              <ToggleGroupItem value="day">{m.scheduling_day()}</ToggleGroupItem>
              <ToggleGroupItem value="week">{m.scheduling_week()}</ToggleGroupItem>
            </ToggleGroup>
            {hasResources ? (
              <ToggleGroup
                size="sm"
                className="w-full lg:w-auto"
                value={group}
                onValueChange={(next) =>
                  update({ group: next === "staff" ? "staff" : "resources" })
                }
              >
                <ToggleGroupItem value="staff">{m.scheduling_practitioners()}</ToggleGroupItem>
                <ToggleGroupItem value="resources">{m.scheduling_resources()}</ToggleGroupItem>
              </ToggleGroup>
            ) : null}
            {selected ? (
              <ScheduleFilter
                schedules={schedules}
                selected={selected}
                all={all}
                day={view === "day"}
                onChange={select}
              />
            ) : null}
          </div>
        </div>
        <CalendarLegend />
      </div>
      <OrphanedWarning onOpen={setAppointmentId} />
      {selected ? (
        <CalendarSection
          columns={columns}
          selected={selected}
          date={date}
          monday={monday}
          onDate={setDate}
          onBook={(schedule, opening) =>
            setDraft({
              scheduleId: schedule.id,
              startsAt: opening.startsAt,
              serviceIds: opening.services,
            })
          }
          onOpen={setAppointmentId}
        />
      ) : null}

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
  monday: string;
  onDate: (date: string) => void;
  onBook: (schedule: Schedule, opening: Opening) => void;
  onOpen: (appointmentId: string) => void;
}

/** The calendar once its appointments are known: without them, every time would look free. */
function CalendarSection({
  columns,
  selected,
  date,
  monday,
  onDate,
  onBook,
  onOpen,
}: Readonly<CalendarSectionProps>) {
  const { timeZone } = useSchedulingOrg();
  const { data, isError, refetch } = useCalendar(
    toDateTimeStart(monday, timeZone) ?? "",
    toDateTimeStart(shift(monday, 7), timeZone) ?? "",
  );
  const { byDay, failed, loading, retry } = useCalendarTimes(
    columns.map((column) => column.schedule),
    monday,
  );
  const calendar = { timeZone, onBook, onOpen, byDay };

  return (
    <>
      {isError ? (
        <LoadError message={m.scheduling_calendar_load_error()} onRetry={() => void refetch()} />
      ) : null}
      {data || isError ? null : <Loading />}
      {data ? (
        <>
          {failed ? <LoadError message={m.booking_load_error()} onRetry={retry} /> : null}
          <div className="grid grid-cols-7 gap-1 lg:hidden">
            {Array.from({ length: 7 }, (_, i) => shift(monday, i)).map((day) => (
              <Button
                key={day}
                className="h-auto flex-col gap-1 px-0 py-2"
                variant={day === date ? "default" : "ghost"}
                onClick={() => onDate(day)}
                aria-pressed={day === date}
                aria-label={formatDay(day, "EEEE d MMMM yyyy")}
              >
                <span className="text-xs">{formatDay(day, "EEE")}</span>
                {formatDay(day, "d")}
                <span
                  className={cn(
                    "size-1 rounded-full",
                    byDay.has(`${selected.id}:${day}`) ? "bg-current" : "bg-transparent",
                  )}
                />
              </Button>
            ))}
          </div>
          {selected.manageable ? (
            <p className="text-xs text-muted-foreground lg:hidden">
              {m.scheduling_available_days()}
            </p>
          ) : null}
          {!selected.manageable ? (
            <span
              className={cn(
                "text-sm font-medium text-muted-foreground",
                columns.some((c) => c.schedule.manageable) && "lg:hidden",
              )}
            >
              {m.scheduling_read_only()} · {scheduleName(selected)}
            </span>
          ) : null}
          {loading ? (
            <p role="status" className="hidden text-sm text-muted-foreground lg:block">
              {m.common_loading()}
            </p>
          ) : null}
          <CalendarGrid columns={columns} {...data} {...calendar} />
          <DayAgenda
            loading={loading}
            failed={failed}
            schedule={selected}
            date={date}
            {...data}
            {...calendar}
          />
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
  all: boolean,
): CalendarColumn[] {
  if (view === "day") {
    const visible = !all && selected ? [selected] : schedules;
    return visible.map((schedule) => ({ title: scheduleName(schedule), date, schedule }));
  }
  if (!selected) {
    return [];
  }
  return Array.from({ length: 7 }, (_, index) => {
    const day = shift(monday, index);
    return { title: formatDay(day, "EEE d MMM"), date: day, schedule: selected };
  });
}
