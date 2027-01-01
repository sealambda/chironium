import {
  CalendarDays,
  Clock,
  type LucideIcon,
  MapPin,
  Monitor,
  UserRound,
  Video,
} from "lucide-react";

import type {
  AppointmentDetails,
  AttendeeStatus,
} from "@/features/scheduling/api/appointments-api";
import { ATTENDEE_STATUS } from "@/features/scheduling/model/attendee-status";
import { currentSchedules, scheduleName } from "@/features/scheduling/model/schedules";
import * as m from "@/paraglide/messages";
import { Badge } from "@/shared/ui/badge";
import { DialogTitle } from "@/shared/ui/dialog";
import { formatZoned } from "@/shared/utils/zoned-format";

type SummaryProps = { appointment: AppointmentDetails; timeZone: string };

function SummaryRow({
  icon: Icon,
  label,
  value,
}: Readonly<{ icon: LucideIcon; label: string; value: string }>) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5">
      <dt className="flex w-28 shrink-0 items-center gap-2 text-muted-foreground">
        <Icon className="size-4" aria-hidden />
        {label}
      </dt>
      <dd className="min-w-0 grow basis-32 font-medium wrap-anywhere">{value}</dd>
    </div>
  );
}

function appointmentStatus(appointment: AppointmentDetails, attendee?: AttendeeStatus) {
  if (appointment.status === "CANCELLED") {
    return ATTENDEE_STATUS.CANCELLED;
  }
  if (attendee) {
    return ATTENDEE_STATUS[attendee];
  }
  if (appointment.status === "FULFILLED") {
    return { variant: "success", label: m.scheduling_completed } as const;
  }
  return ATTENDEE_STATUS.BOOKED;
}

export function AppointmentSummary({ appointment, timeZone }: Readonly<SummaryProps>) {
  const schedules = currentSchedules(appointment.allocations);
  const person = appointment.places === 1 ? appointment.attendees[0] : undefined;
  const status = appointmentStatus(appointment, person?.status);
  const date = formatZoned(appointment.startsAt, "PPPP", timeZone);
  const start = formatZoned(appointment.startsAt, "HH:mm", timeZone);
  const end = formatZoned(appointment.endsAt, "HH:mm", timeZone);
  const sameDate = date === formatZoned(appointment.endsAt, "PPPP", timeZone);
  const names = (kind: (typeof schedules)[number]["kind"]) =>
    schedules
      .filter((item) => item.kind === kind)
      .map(scheduleName)
      .join(", ");
  const equipment = names("EQUIPMENT");
  const location = appointment.online
    ? m.scheduling_online()
    : names("ROOM") || m.scheduling_in_person();
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 pe-7">
        <DialogTitle className="leading-6 wrap-anywhere">{appointment.service.name}</DialogTitle>
        <Badge variant={status.variant}>{status.label()}</Badge>
        {appointment.seriesId ? (
          <Badge variant="secondary">{m.scheduling_part_of_series()}</Badge>
        ) : null}
      </div>
      <dl className="divide-y border-y text-start text-sm">
        <SummaryRow icon={CalendarDays} label={m.common_date()} value={date} />
        <SummaryRow
          icon={Clock}
          label={m.common_time()}
          value={
            sameDate
              ? `${start}–${end}`
              : `${start}–${end} · ${formatZoned(appointment.endsAt, "PP", timeZone)}`
          }
        />
        <SummaryRow
          icon={UserRound}
          label={m.scheduling_practitioner()}
          value={names("STAFF") || "—"}
        />
        <SummaryRow
          icon={appointment.online ? Video : MapPin}
          label={m.scheduling_location()}
          value={location}
        />
        {equipment ? (
          <SummaryRow icon={Monitor} label={m.scheduling_equipment()} value={equipment} />
        ) : null}
      </dl>
    </>
  );
}
