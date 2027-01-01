import { CalendarDays, CalendarX, ChevronRight, History, Plus } from "lucide-react";
import { useState } from "react";

import type { PatientAppointment } from "@/features/scheduling/api/appointments-api";
import type { PatientOption } from "@/features/scheduling/api/patient-search-api";
import {
  usePatientAppointments,
  useSchedulingOrg,
  useSchedulingSetup,
} from "@/features/scheduling/hooks/use-scheduling";
import { ATTENDEE_STATUS } from "@/features/scheduling/model/attendee-status";
import { currentSchedules, scheduleName } from "@/features/scheduling/model/schedules";
import { AppointmentDialog } from "@/features/scheduling/ui/appointment/appointment-dialog";
import { BookAppointmentDialog } from "@/features/scheduling/ui/booking/book-appointment-dialog";
import { LoadError } from "@/features/scheduling/ui/load-error";
import * as m from "@/paraglide/messages";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { DetailSection } from "@/shared/ui/detail-section";
import { FilterChip } from "@/shared/ui/filter-chip";
import { PatientDetailEmptyCard } from "@/shared/ui/patient-detail-empty-card";
import { Skeleton } from "@/shared/ui/skeleton";
import { formatZoned } from "@/shared/utils/zoned-format";

const PREVIEW_COUNT = 5;

/** The patient's upcoming and past appointments. Renders nothing while scheduling is off. */
export function PatientAppointmentsCard({ patient }: Readonly<{ patient: PatientOption }>) {
  const { enabled } = useSchedulingOrg();
  const { data: setup, isError: setupError, refetch: retrySetup } = useSchedulingSetup();
  const { data, isError, refetch } = usePatientAppointments(patient.id);
  const [isBooking, setIsBooking] = useState(false);
  const [appointmentId, setAppointmentId] = useState<string | null>(null);

  if (enabled && setupError) {
    return <LoadError message={m.scheduling_setup_error()} onRetry={() => void retrySetup()} />;
  }
  if (!(enabled && setup)) {
    return null;
  }

  const canBook = setup.schedules.some(
    (schedule) => schedule.kind === "STAFF" && schedule.manageable && schedule.bookable,
  );

  return (
    <div data-testid="patient-appointments">
      <DetailSection
        collapsible
        title={m.scheduling_appointments()}
        action={
          canBook ? (
            <Button
              size="sm"
              className="w-8 justify-center gap-1.5 px-0 lg:w-auto lg:px-2.5"
              aria-label={m.scheduling_book()}
              onClick={() => setIsBooking(true)}
            >
              <Plus aria-hidden />
              <span className="hidden lg:inline">{m.scheduling_book()}</span>
            </Button>
          ) : null
        }
      >
        {isError ? (
          <LoadError
            message={m.scheduling_appointments_load_error()}
            onRetry={() => void refetch()}
          />
        ) : null}
        {data || isError ? null : <Skeleton className="h-20 w-full" />}
        {data ? <AppointmentLists key={patient.id} items={data} onOpen={setAppointmentId} /> : null}
      </DetailSection>
      {isBooking ? (
        <BookAppointmentDialog
          setup={setup}
          draft={{ patient }}
          onClose={() => setIsBooking(false)}
        />
      ) : null}
      {appointmentId ? (
        <AppointmentDialog
          appointmentId={appointmentId}
          setup={setup}
          onClose={() => setAppointmentId(null)}
        />
      ) : null}
    </div>
  );
}

type Filter = "upcoming" | "past" | "cancelled";

interface AppointmentListProps {
  items: PatientAppointment[];
  onOpen: (appointmentId: string) => void;
}

function AppointmentLists({ items, onOpen }: Readonly<AppointmentListProps>) {
  const [filter, setFilter] = useState<Filter>("upcoming");
  const [expanded, setExpanded] = useState(false);
  const now = Date.now();
  const groups: Record<Filter, PatientAppointment[]> = { upcoming: [], past: [], cancelled: [] };
  for (const item of items) {
    const period = Date.parse(item.appointment.endsAt) > now ? "upcoming" : "past";
    groups[item.status === "CANCELLED" ? "cancelled" : period].push(item);
  }
  const filters = [
    {
      value: "upcoming",
      icon: CalendarDays,
      label: m.scheduling_upcoming(),
      empty: m.scheduling_upcoming_empty(),
    },
    { value: "past", icon: History, label: m.scheduling_past(), empty: m.scheduling_past_empty() },
    {
      value: "cancelled",
      icon: CalendarX,
      label: m.scheduling_status_cancelled(),
      empty: m.scheduling_cancelled_empty(),
    },
  ] as const;
  const rows = groups[filter].sort(
    (a, b) =>
      (filter === "upcoming" ? 1 : -1) *
      (Date.parse(a.appointment.startsAt) - Date.parse(b.appointment.startsAt)),
  );
  const selected = filters.find((f) => f.value === filter) ?? filters[0];
  return (
    <>
      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="sr-only">{m.scheduling_filters()}</legend>
        {filters.map(({ label, value, icon }) => (
          <FilterChip
            key={value}
            icon={icon}
            active={filter === value}
            onClick={() => {
              setExpanded(false);
              setFilter(value);
            }}
          >
            {label} ({groups[value].length})
          </FilterChip>
        ))}
      </fieldset>
      {rows.length === 0 ? (
        <PatientDetailEmptyCard icon={selected.icon} title={selected.empty} />
      ) : (
        <AppointmentList items={expanded ? rows : rows.slice(0, PREVIEW_COUNT)} onOpen={onOpen} />
      )}
      {rows.length > PREVIEW_COUNT && !expanded ? (
        <Button size="sm" variant="link" className="self-start" onClick={() => setExpanded(true)}>
          {m.scheduling_past_show_all({ count: rows.length })}
        </Button>
      ) : null}
    </>
  );
}

function AppointmentList({ items, onOpen }: Readonly<AppointmentListProps>) {
  const { timeZone } = useSchedulingOrg();
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {items.map(({ id, appointmentId, status, appointment }) => {
        const badge = ATTENDEE_STATUS[status];
        const schedules = currentSchedules(appointment.allocations);
        const staff = schedules.find((s) => s.kind === "STAFF");
        const location = appointment.online
          ? m.scheduling_online()
          : schedules.find((s) => s.kind === "ROOM")?.name;
        const subtitle = [staff && scheduleName(staff), location].filter(Boolean).join(" · ");
        return (
          <li key={id}>
            <button
              type="button"
              onClick={() => onOpen(appointmentId)}
              className="flex w-full items-start gap-3 px-4 py-3 text-start text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset lg:items-center"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1 lg:grid lg:grid-cols-3 lg:items-center lg:gap-3">
                <span className="font-medium wrap-anywhere">{appointment.service.name}</span>
                <span className="tabular-nums">
                  {formatZoned(appointment.startsAt, "d MMM yyyy, HH:mm", timeZone)}–
                  {formatZoned(appointment.endsAt, "HH:mm", timeZone)}
                </span>
                {subtitle ? (
                  <span className="wrap-anywhere text-muted-foreground">{subtitle}</span>
                ) : null}
              </span>
              {status === "CANCELLED" ? (
                <span className="sr-only">{badge.label()}</span>
              ) : (
                <Badge variant={badge.variant}>{badge.label()}</Badge>
              )}
              <ChevronRight
                aria-hidden
                className="size-4 shrink-0 self-center text-muted-foreground"
              />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
