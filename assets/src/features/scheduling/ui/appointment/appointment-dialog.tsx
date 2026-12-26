import { Video } from "lucide-react";
import { useState } from "react";

import {
  type AppointmentDetails,
  addAttendee,
  cancelAppointment,
  type PatientOption,
  type SchedulingSetup,
  type SeriesScope,
} from "@/features/scheduling/api/scheduling-api";
import {
  useAppointment,
  useSchedulingAction,
  useSchedulingOrg,
} from "@/features/scheduling/hooks/use-scheduling";
import { currentSchedules, scheduleName } from "@/features/scheduling/model/schedules";
import { ActionError } from "@/features/scheduling/ui/action-error";
import { PatientPicker } from "@/features/scheduling/ui/booking/patient-picker";
import { ScopeChoice } from "@/features/scheduling/ui/scope-choice";
import * as m from "@/paraglide/messages";
import { Badge } from "@/shared/ui/badge";
import { Button, buttonVariants } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Loading } from "@/shared/ui/loading";
import { cn } from "@/shared/utils/utils";
import { formatStart, formatZoned } from "@/shared/utils/zoned-format";

import { AttendeeRow } from "./attendee-row";
import { MoveAppointmentForm } from "./move-appointment-form";

interface AppointmentDialogProps {
  appointmentId: string;
  setup: SchedulingSetup;
  onClose: () => void;
}

type Mode = "details" | "move" | "cancel";

/** An appointment's details, and everything staff can do with it. */
export function AppointmentDialog({
  appointmentId,
  setup,
  onClose,
}: Readonly<AppointmentDialogProps>) {
  const { timeZone } = useSchedulingOrg();
  const { data: appointment, isLoading } = useAppointment(appointmentId);
  const action = useSchedulingAction();
  const [mode, setMode] = useState<Mode>("details");

  return (
    <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-dvh overflow-y-auto sm:max-w-lg"
        data-testid="appointment-dialog"
      >
        <DialogHeader>
          <DialogTitle>{appointment?.service.name ?? m.scheduling_appointment()}</DialogTitle>
          {appointment ? (
            <DialogDescription>
              {formatStart(appointment.startsAt, timeZone)}–
              {formatZoned(appointment.endsAt, "HH:mm", timeZone)}
              {" · "}
              {currentSchedules(appointment.allocations).map(scheduleName).join(", ")}
            </DialogDescription>
          ) : null}
        </DialogHeader>
        {isLoading ? <Loading /> : null}
        {!isLoading && !appointment ? <p>{m.scheduling_appointment_missing()}</p> : null}
        <ActionError message={action.error} />
        {appointment && mode === "details" ? (
          <Details appointment={appointment} action={action} onModeChange={setMode} />
        ) : null}
        {appointment && mode === "move" ? (
          <MoveAppointmentForm
            // After a conflict the form starts over from the current state.
            key={appointment.version}
            appointment={appointment}
            setup={setup}
            action={action}
            onDone={onClose}
            onBack={() => setMode("details")}
          />
        ) : null}
        {appointment && mode === "cancel" ? (
          <CancelForm
            appointment={appointment}
            action={action}
            onDone={onClose}
            onBack={() => setMode("details")}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface SectionProps {
  appointment: AppointmentDetails;
  action: ReturnType<typeof useSchedulingAction>;
}

function Details({
  appointment,
  action,
  onModeChange,
}: Readonly<SectionProps & { onModeChange: (mode: Mode) => void }>) {
  const canManage = appointment.allocations.some(
    ({ active, schedule }) => active && schedule.manageable,
  );
  const isGroup = appointment.places > 1;
  const attendees = appointment.attendees.filter((attendee) => attendee.status !== "CANCELLED");
  const hidden = appointment.placesTaken - attendees.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {appointment.status === "CANCELLED" ? (
          <Badge variant="outline">{m.scheduling_status_cancelled()}</Badge>
        ) : null}
        {appointment.seriesId ? (
          <Badge variant="secondary">{m.scheduling_part_of_series()}</Badge>
        ) : null}
        {isGroup ? (
          <Badge variant="secondary">
            {m.scheduling_places_taken({
              taken: appointment.placesTaken,
              places: appointment.places,
            })}
          </Badge>
        ) : null}
      </div>

      <JoinOnline appointment={appointment} />

      <ul className="divide-y" aria-label={m.scheduling_attendees()}>
        {(isGroup ? attendees : appointment.attendees).map((attendee) => (
          <AttendeeRow
            key={attendee.id}
            attendee={attendee}
            action={action}
            canManage={canManage}
            canRemove={isGroup}
          />
        ))}
      </ul>
      {isGroup && attendees.length === 0 && hidden === 0 ? (
        <p className="text-sm text-muted-foreground">{m.scheduling_no_attendees()}</p>
      ) : null}
      {hidden > 0 ? (
        <p className="text-sm text-muted-foreground">
          {m.scheduling_hidden_attendees({ count: hidden })}
        </p>
      ) : null}

      {/* Someone can still walk in after the first arrivals. */}
      {isGroup && canManage && appointment.status !== "CANCELLED" ? (
        <AddAttendee appointment={appointment} action={action} />
      ) : null}

      {canManage && appointment.status === "BOOKED" ? (
        <div className="flex justify-end gap-2 border-t pt-4">
          <Button variant="destructive" onClick={() => onModeChange("cancel")}>
            {isGroup ? m.scheduling_cancel_session() : m.scheduling_cancel_appointment()}
          </Button>
          <Button variant="outline" onClick={() => onModeChange("move")}>
            {m.scheduling_move()}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Where an online appointment takes place, or a warning when nobody can join it. */
function JoinOnline({ appointment }: Readonly<Pick<SectionProps, "appointment">>) {
  if (!appointment.online || appointment.status === "CANCELLED") {
    return null;
  }
  if (!appointment.videoUrl) {
    return (
      <p className="text-sm text-warning-muted-foreground">{m.scheduling_video_link_missing()}</p>
    );
  }
  return (
    <a
      href={appointment.videoUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(buttonVariants({ variant: "outline" }), "self-start")}
    >
      <Video aria-hidden />
      {m.scheduling_join_online()}
    </a>
  );
}

function AddAttendee({ appointment, action }: Readonly<SectionProps>) {
  const [patient, setPatient] = useState<PatientOption | null>(null);
  if (appointment.placesTaken >= appointment.places) {
    return <p className="text-sm text-muted-foreground">{m.scheduling_session_full()}</p>;
  }

  const add = async () => {
    if (!patient) {
      return;
    }
    await action.run(async (orgId) => {
      await addAttendee(orgId, { appointmentId: appointment.id, clientId: patient.id });
      // Before the refetch: later, it would wipe a name typed for the next patient.
      setPatient(null);
    }, m.scheduling_attendee_added());
  };

  return (
    <div className="flex items-center gap-2">
      <div className="flex-1">
        <PatientPicker
          // Clears the typed name once the patient has been added.
          key={appointment.placesTaken}
          value={patient}
          onChange={setPatient}
        />
      </div>
      <Button disabled={!patient} loading={action.busy} onClick={() => void add()}>
        {m.common_add()}
      </Button>
    </div>
  );
}

function CancelForm({
  appointment,
  action,
  onDone,
  onBack,
}: Readonly<SectionProps & { onDone: () => void; onBack: () => void }>) {
  const [scope, setScope] = useState<SeriesScope>("ONE");
  const cancel = async () => {
    const cancelled = await action.run(
      (orgId) => cancelAppointment(orgId, appointment.id, { scope, version: appointment.version }),
      m.scheduling_cancelled(),
    );
    if (cancelled) {
      onDone();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p>{m.scheduling_cancel_question()}</p>
      {appointment.seriesId ? <ScopeChoice value={scope} onChange={setScope} /> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onBack} disabled={action.busy}>
          {m.common_back()}
        </Button>
        <Button variant="destructive" onClick={() => void cancel()} loading={action.busy}>
          {m.scheduling_cancel_confirm()}
        </Button>
      </div>
    </div>
  );
}
