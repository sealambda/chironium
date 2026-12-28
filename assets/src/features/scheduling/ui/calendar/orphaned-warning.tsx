import { AlertTriangle } from "lucide-react";

import {
  useOrphanedAppointments,
  useSchedulingOrg,
} from "@/features/scheduling/hooks/use-scheduling";
import { scheduleName } from "@/features/scheduling/model/schedules";
import { LoadError } from "@/features/scheduling/ui/load-error";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { formatPersonName } from "@/shared/utils/person-utils";
import { formatZoned } from "@/shared/utils/zoned-format";

/** Upcoming appointments whose practitioner or room is gone, to move or cancel. */
export function OrphanedWarning({ onOpen }: Readonly<{ onOpen: (appointmentId: string) => void }>) {
  const { timeZone } = useSchedulingOrg();
  const { data = [], isError, refetch } = useOrphanedAppointments();
  if (isError) {
    return (
      <LoadError message={m.scheduling_orphaned_load_error()} onRetry={() => void refetch()} />
    );
  }
  if (data.length === 0) {
    return null;
  }

  return (
    <section
      className="flex flex-col gap-2 rounded-xl border border-warning/20 bg-warning-muted p-4 text-sm text-warning-muted-foreground"
      data-testid="orphaned-appointments"
    >
      <p className="flex items-center gap-2 font-medium">
        <AlertTriangle className="size-4" aria-hidden />
        {m.scheduling_orphaned_title()}
      </p>
      <p>{m.scheduling_orphaned_desc()}</p>
      <ul className="flex flex-wrap gap-2">
        {data.map((allocation) => (
          <li key={allocation.id}>
            <Button
              className="h-auto flex-wrap justify-start py-2 text-start whitespace-normal"
              size="sm"
              variant="outline"
              disabled={!allocation.appointment}
              onClick={() => onOpen(allocation.appointmentId)}
            >
              {formatZoned(
                allocation.appointment?.startsAt ?? allocation.startsAt,
                "EEE d MMM, HH:mm",
                timeZone,
              )}
              {" · "}
              {scheduleName(allocation.schedule)} · {allocation.appointment?.service.name}{" "}
              {allocation.appointment?.attendees
                .filter((a) => a.status !== "CANCELLED")
                .map((a) => formatPersonName(a.patient.person?.name))
                .join(", ")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
