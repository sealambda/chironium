import { useEffect, useState } from "react";

import {
  type Attendee,
  type AttendeeStatus,
  cancelAttendee,
  markAttendee,
} from "@/features/scheduling/api/appointments-api";
import type { useSchedulingAction } from "@/features/scheduling/hooks/use-scheduling";
import { ATTENDEE_STATUS } from "@/features/scheduling/model/attendee-status";
import * as m from "@/paraglide/messages";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { formatPersonName } from "@/shared/utils/person-utils";

interface AttendeeRowProps {
  attendee: Attendee;
  action: ReturnType<typeof useSchedulingAction>;
  canManage: boolean;
  /** In a group, a client can leave without cancelling the session. */
  canRemove: boolean;
  startsAt: string;
}

const CHECK_IN_WINDOW_MS = 30 * 60_000;
function useAttendanceTime(startsAt: string) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return Date.parse(startsAt) - now;
}
/** One client's place: whether they came, and for groups, a way to free it. */
export function AttendeeRow({
  attendee,
  action,
  canManage,
  canRemove,
  startsAt,
}: Readonly<AttendeeRowProps>) {
  const [confirm, setConfirm] = useState(false);
  const name = formatPersonName(attendee.patient.person?.name);
  if (attendee.status === "CANCELLED") {
    return (
      <li className="font-medium wrap-anywhere" data-testid="attendee-row">
        {name}
      </li>
    );
  }
  const status = ATTENDEE_STATUS[attendee.status];
  const canReleasePlace = canRemove && attendee.status === "BOOKED";
  return (
    <li className="flex flex-wrap items-center gap-2 py-1" data-testid="attendee-row">
      <span className="font-medium wrap-anywhere">{name}</span>
      {canRemove ? <Badge variant={status.variant}>{status.label()}</Badge> : null}
      {canManage ? (
        <AttendanceActions
          attendee={attendee}
          action={action}
          canRemove={canRemove}
          startsAt={startsAt}
          onRemove={() => setConfirm(true)}
        />
      ) : null}
      {confirm && canReleasePlace ? (
        <div className="flex w-full flex-wrap items-center justify-end gap-2 rounded-md border p-3 text-sm">
          <span className="me-auto">{m.scheduling_remove_confirm({ name })}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={action.busy}
            onClick={() => setConfirm(false)}
          >
            {m.common_back()}
          </Button>
          <Button
            size="sm"
            variant="destructive"
            loading={action.busy}
            onClick={() =>
              void action.run(
                (orgId) => cancelAttendee(orgId, attendee),
                m.scheduling_attendee_removed(),
              )
            }
          >
            {m.scheduling_remove_place()}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function AttendanceActions({
  attendee,
  action,
  canRemove,
  startsAt,
  onRemove,
}: Readonly<Omit<AttendeeRowProps, "canManage"> & { onRemove: () => void }>) {
  const until = useAttendanceTime(startsAt);
  const name = formatPersonName(attendee.patient.person?.name);
  const mark = (next: AttendeeStatus) =>
    action.run((orgId) => markAttendee(orgId, attendee, next), m.scheduling_attendee_updated());

  return (
    <span className="ms-auto flex flex-wrap gap-1">
      {attendee.status === "BOOKED" ? (
        <>
          {until <= CHECK_IN_WINDOW_MS ? (
            <Button size="sm" disabled={action.busy} onClick={() => mark("ARRIVED")}>
              {m.scheduling_mark_arrived()}
            </Button>
          ) : null}
          {until <= 0 ? (
            <Button
              size="sm"
              variant="outline"
              disabled={action.busy}
              onClick={() => mark("NO_SHOW")}
            >
              {m.scheduling_mark_no_show()}
            </Button>
          ) : null}
          {canRemove ? (
            <Button
              size="sm"
              variant="destructive"
              disabled={action.busy}
              aria-label={m.scheduling_attendee_remove_named({ name })}
              onClick={onRemove}
            >
              {m.scheduling_attendee_remove()}
            </Button>
          ) : null}
        </>
      ) : (
        <Button size="sm" variant="ghost" disabled={action.busy} onClick={() => mark("BOOKED")}>
          {m.scheduling_mark_undo()}
        </Button>
      )}
    </span>
  );
}
