import { useState } from "react";

import { deleteResource } from "@/features/scheduling/api/schedules-api";
import type { Schedule } from "@/features/scheduling/api/setup-api";
import { useUpcoming } from "@/features/scheduling/hooks/use-scheduling";
import { byName, scheduleName } from "@/features/scheduling/model/schedules";
import { hoursOn, WEEKDAYS, weekdayDate } from "@/features/scheduling/model/weekly-hours";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { formatDay } from "@/shared/utils/zoned-format";

import { ConfirmDeleteDialog } from "./confirm-delete-dialog";
import { ResourceDialog } from "./resource-dialog";
import { SettingsRow, SettingsSection } from "./settings-section";
import { WeeklyHoursDialog } from "./weekly-hours-dialog";

/** "Mon 09:00–13:00, 14:00–18:00 · Tue …". */
function hoursSummary(schedule: Schedule) {
  if (schedule.workingHours.length === 0) {
    return schedule.kind === "STAFF" ? m.scheduling_hours_none() : m.scheduling_hours_always();
  }
  return (
    <div className="flex flex-wrap gap-2">
      {WEEKDAYS.flatMap((weekday) => {
        const windows = hoursOn(schedule.workingHours, weekday);
        if (windows.length === 0) {
          return [];
        }
        const times = windows.map(
          ({ startsAt, endsAt }) => `${startsAt.slice(0, 5)}–${endsAt.slice(0, 5)}`,
        );
        return [
          <span key={weekday} className="rounded-md bg-muted px-2 py-1 tabular-nums">
            <strong className="font-medium text-foreground">
              {formatDay(weekdayDate(weekday), "EEE")}
            </strong>{" "}
            {times.join(", ")}
          </span>,
        ];
      })}
    </div>
  );
}

function deletionImpact(visits: ReturnType<typeof useUpcoming>) {
  if (visits.isError) {
    return m.scheduling_appointments_load_error();
  }
  return visits.data
    ? m.scheduling_resource_impact({ count: visits.data.length })
    : m.common_loading();
}

interface SchedulesSectionProps {
  title: string;
  description: string;
  schedules: Schedule[];
  /** Rooms and equipment are added here; practitioners come from the members. */
  editable?: boolean;
}

export function SchedulesSection({
  title,
  description,
  schedules,
  editable = false,
}: Readonly<SchedulesSectionProps>) {
  const [hoursOf, setHoursOf] = useState<Schedule | null>(null);
  const [editing, setEditing] = useState<{ resource: Schedule | null } | null>(null);
  const [deleting, setDeleting] = useState<Schedule | null>(null);

  const visits = useUpcoming(deleting ? { scheduleId: { eq: deleting.id } } : null);
  return (
    <>
      <SettingsSection
        title={title}
        description={description}
        addLabel={editable ? m.scheduling_resource_add() : undefined}
        onAdd={() => setEditing({ resource: null })}
        empty={editable ? m.scheduling_resources_empty() : m.scheduling_hours_empty()}
        isEmpty={schedules.length === 0}
      >
        {[...schedules].sort(byName).map((schedule) => (
          <SettingsRow
            key={schedule.id}
            title={scheduleName(schedule)}
            detail={hoursSummary(schedule)}
          >
            <Button size="sm" variant="ghost" onClick={() => setHoursOf(schedule)}>
              {m.scheduling_hours_edit()}
            </Button>
            {editable ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditing({ resource: schedule })}
                >
                  {m.scheduling_rename()}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDeleting(schedule)}>
                  {m.common_delete()}
                </Button>
              </>
            ) : null}
          </SettingsRow>
        ))}
      </SettingsSection>
      {hoursOf ? <WeeklyHoursDialog schedule={hoursOf} onClose={() => setHoursOf(null)} /> : null}
      {editing ? (
        <ResourceDialog resource={editing.resource} onClose={() => setEditing(null)} />
      ) : null}
      {deleting ? (
        <ConfirmDeleteDialog
          name={scheduleName(deleting)}
          disabled={!visits.data || visits.isFetching || visits.isError}
          description={deletionImpact(visits)}
          onDelete={(organizationId) => deleteResource(organizationId, deleting.id)}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </>
  );
}
