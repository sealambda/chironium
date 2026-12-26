import {
  type Attendee,
  type AttendeeStatus,
  cancelAttendee,
  markAttendee,
} from "@/features/scheduling/api/scheduling-api";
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
}

/** One client's place: whether they came, and for groups, a way to free it. */
export function AttendeeRow({
  attendee,
  action,
  canManage,
  canRemove,
}: Readonly<AttendeeRowProps>) {
  const name = formatPersonName(attendee.patient.person?.name);
  const status = ATTENDEE_STATUS[attendee.status];
  const mark = (next: AttendeeStatus) =>
    action.run((orgId) => markAttendee(orgId, attendee, next), m.scheduling_attendee_updated());

  return (
    <li className="flex flex-wrap items-center gap-2 py-2" data-testid="attendee-row">
      <span className="font-medium">{name}</span>
      <Badge variant={status.variant}>{status.label()}</Badge>
      {canManage && attendee.status !== "CANCELLED" ? (
        <span className="ms-auto flex flex-wrap gap-1">
          {attendee.status === "BOOKED" ? (
            <>
              <Button size="sm" disabled={action.busy} onClick={() => mark("ARRIVED")}>
                {m.scheduling_mark_arrived()}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={action.busy}
                onClick={() => mark("NO_SHOW")}
              >
                {m.scheduling_mark_no_show()}
              </Button>
              {canRemove ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={action.busy}
                  aria-label={m.scheduling_attendee_remove_named({ name })}
                  onClick={() =>
                    action.run(
                      (orgId) => cancelAttendee(orgId, attendee),
                      m.scheduling_attendee_removed(),
                    )
                  }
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
      ) : null}
    </li>
  );
}
