import { CalendarDays, Plus } from "lucide-react";
import { useState } from "react";

import type { PatientAppointment, PatientOption } from "@/features/scheduling/api/scheduling-api";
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
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";
import { formatZoned } from "@/shared/utils/zoned-format";

const PAST_SHOWN = 5;

/** The patient's upcoming and past appointments. Renders nothing while scheduling is off. */
export function PatientAppointmentsCard({ patient }: Readonly<{ patient: PatientOption }>) {
  const { enabled } = useSchedulingOrg();
  const { data: setup } = useSchedulingSetup();
  const { data, isError, refetch } = usePatientAppointments(patient.id);
  const [isBooking, setIsBooking] = useState(false);
  const [appointmentId, setAppointmentId] = useState<string | null>(null);

  if (!(enabled && setup)) {
    return null;
  }

  const canBook = setup.schedules.some(
    (schedule) => schedule.kind === "STAFF" && schedule.manageable && schedule.bookable,
  );

  return (
    <Card data-testid="patient-appointments">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
          {m.scheduling_appointments()}
        </CardTitle>
        {canBook ? (
          <CardAction>
            <Button size="sm" variant="outline" onClick={() => setIsBooking(true)}>
              <Plus aria-hidden />
              {m.scheduling_book()}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      {isError ? (
        <CardContent>
          <LoadError
            message={m.scheduling_appointments_load_error()}
            onRetry={() => void refetch()}
          />
        </CardContent>
      ) : null}
      {data || isError ? null : (
        <CardContent>
          <Skeleton className="h-20 w-full" />
        </CardContent>
      )}
      {data ? <AppointmentLists items={data} onOpen={setAppointmentId} /> : null}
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
    </Card>
  );
}

/** Upcoming appointments next to the past ones, of which only the latest show at first. */
function AppointmentLists({
  items,
  onOpen,
}: Readonly<Pick<AppointmentListProps, "items" | "onOpen">>) {
  const [showsAllPast, setShowsAllPast] = useState(false);

  const now = Date.now();
  const startOf = (item: PatientAppointment) => new Date(item.appointment.startsAt).getTime();
  const isUpcoming = (item: PatientAppointment) =>
    new Date(item.appointment.endsAt).getTime() > now && item.status !== "CANCELLED";
  const upcoming = items.filter(isUpcoming).sort((a, b) => startOf(a) - startOf(b));
  const past = items.filter((item) => !isUpcoming(item)).sort((a, b) => startOf(b) - startOf(a));

  return (
    <CardContent className="grid gap-6 lg:grid-cols-2">
      <AppointmentList
        title={m.scheduling_upcoming()}
        empty={m.scheduling_upcoming_empty()}
        items={upcoming}
        onOpen={onOpen}
      />
      <div className="flex flex-col items-start gap-2">
        <AppointmentList
          title={m.scheduling_past()}
          empty={m.scheduling_past_empty()}
          items={showsAllPast ? past : past.slice(0, PAST_SHOWN)}
          onOpen={onOpen}
        />
        {past.length > PAST_SHOWN && !showsAllPast ? (
          <Button size="sm" variant="link" onClick={() => setShowsAllPast(true)}>
            {m.scheduling_past_show_all({ count: past.length })}
          </Button>
        ) : null}
      </div>
    </CardContent>
  );
}

interface AppointmentListProps {
  title: string;
  empty: string;
  items: PatientAppointment[];
  onOpen: (appointmentId: string) => void;
}

function AppointmentList({ title, empty, items, onOpen }: Readonly<AppointmentListProps>) {
  const { timeZone } = useSchedulingOrg();
  return (
    <section className="w-full">
      <h3 className="mb-2 text-sm font-medium text-muted-foreground">{title}</h3>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      <ul className="flex flex-col gap-1">
        {items.map(({ id, appointmentId, status, appointment }) => {
          const badge = ATTENDEE_STATUS[status];
          const staff = currentSchedules(appointment.allocations).find(
            (schedule) => schedule.kind === "STAFF",
          );
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => onOpen(appointmentId)}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2 text-start text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="font-medium tabular-nums">
                  {formatZoned(appointment.startsAt, "d MMM yyyy, HH:mm", timeZone)}
                </span>
                <span>{appointment.service.name}</span>
                {staff ? (
                  <span className="text-muted-foreground">{scheduleName(staff)}</span>
                ) : null}
                {status === "BOOKED" ? null : (
                  <Badge variant={badge.variant} className="ms-auto">
                    {badge.label()}
                  </Badge>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
