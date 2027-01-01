import { Video } from "lucide-react";
import { useState } from "react";

import {
  type AppointmentDetails,
  addAttendee,
  cancelAppointment,
  type SeriesScope,
} from "@/features/scheduling/api/appointments-api";
import type { PatientOption } from "@/features/scheduling/api/patient-search-api";
import type { SchedulingSetup } from "@/features/scheduling/api/setup-api";
import {
  useAppointment,
  useSchedulingAction,
  useSchedulingOrg,
} from "@/features/scheduling/hooks/use-scheduling";
import { ActionError } from "@/features/scheduling/ui/action-error";
import { PatientPicker } from "@/features/scheduling/ui/booking/patient-picker";
import { ScopeChoice } from "@/features/scheduling/ui/scope-choice";
import * as m from "@/paraglide/messages";
import { Badge } from "@/shared/ui/badge";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Loading } from "@/shared/ui/loading";
import { cn } from "@/shared/utils/utils";

import { AppointmentSummary } from "./appointment-summary";
import { AttendeeRow } from "./attendee-row";
import { MoveAppointmentForm } from "./move-appointment-form";
import { SeriesImpact, useImpact } from "./series-impact";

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
        <DialogHeader className="gap-4 text-start sm:text-start">
          {appointment ? (
            <AppointmentSummary appointment={appointment} timeZone={timeZone} />
          ) : (
            <DialogTitle>{m.scheduling_appointment()}</DialogTitle>
          )}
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

function AttendanceHint({ appointment }: Readonly<Pick<SectionProps, "appointment">>) {
  if (appointment.status === "FULFILLED") {
    return <p className="text-sm text-muted-foreground">{m.scheduling_undo_arrival()}</p>;
  }
  if (appointment.attendees.some((a) => a.status === "NO_SHOW")) {
    return <p className="text-sm text-warning-muted-foreground">{m.scheduling_error_no_show()}</p>;
  }
  return null;
}

function AppointmentAttendees({
  appointment,
  action,
  canManage,
}: Readonly<SectionProps & { canManage: boolean }>) {
  const isGroup = appointment.places > 1;
  const attendees = isGroup
    ? appointment.attendees.filter((a) => a.status !== "CANCELLED")
    : appointment.attendees;
  const hidden = appointment.placesTaken - attendees.length;
  if (!attendees.length && (!isGroup || appointment.status === "CANCELLED")) {
    return null;
  }
  return (
    <section className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm text-muted-foreground">
          {isGroup ? m.scheduling_attendees() : m.scheduling_patient()}
        </h3>
        {isGroup && appointment.status !== "CANCELLED" ? (
          <Badge variant="secondary">
            {m.scheduling_places_taken({
              taken: appointment.placesTaken,
              places: appointment.places,
            })}
          </Badge>
        ) : null}
      </div>

      <ul className="divide-y" aria-label={m.scheduling_attendees()}>
        {attendees.map((attendee) => (
          <AttendeeRow
            key={attendee.id}
            attendee={attendee}
            action={action}
            canManage={canManage}
            startsAt={appointment.startsAt}
            canRemove={isGroup}
          />
        ))}
      </ul>

      {isGroup && appointment.status !== "CANCELLED" && attendees.length === 0 && hidden === 0 ? (
        <p className="text-sm text-muted-foreground">{m.scheduling_no_attendees()}</p>
      ) : null}
      {hidden > 0 ? (
        <p className="text-sm text-muted-foreground">
          {m.scheduling_hidden_attendees({ count: hidden })}
        </p>
      ) : null}
    </section>
  );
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
  return (
    <div className="flex flex-col gap-4">
      <JoinOnline appointment={appointment} />
      <AppointmentAttendees appointment={appointment} action={action} canManage={canManage} />
      {/* Someone can still walk in after the first arrivals. */}
      {isGroup && canManage && appointment.status !== "CANCELLED" ? (
        <AddAttendee appointment={appointment} action={action} />
      ) : null}

      {canManage ? <AttendanceHint appointment={appointment} /> : null}
      {canManage && appointment.status === "BOOKED" ? (
        <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
          <Button
            disabled={appointment.attendees.some((a) => a.status === "NO_SHOW")}
            variant="destructive"
            onClick={() => onModeChange("cancel")}
          >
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
      <div className="min-w-0 flex-1">
        <PatientPicker
          // Clears the typed name once the patient has been added.
          excludedIds={appointment.attendees
            .filter((a) => a.status !== "CANCELLED")
            .map((a) => a.patient.id)}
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
  const impact = useImpact(appointment, scope, "cancel");
  const cancel = async () => {
    if (impact.disabled) {
      return;
    }
    const cancelled = await action.run(
      (orgId) =>
        cancelAppointment(orgId, appointment.id, {
          scope,
          expectedSeries: impact.expectedSeries,
          version: appointment.version,
        }),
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
      {scope === "LATER" ? <SeriesImpact impact={impact} /> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onBack} disabled={action.busy}>
          {m.common_back()}
        </Button>
        <Button
          disabled={impact.disabled}
          variant="destructive"
          onClick={() => void cancel()}
          loading={action.busy}
        >
          {scope === "LATER"
            ? m.scheduling_cancel_many({ count: impact.rows.length })
            : m.scheduling_cancel_confirm()}
        </Button>
      </div>
    </div>
  );
}
