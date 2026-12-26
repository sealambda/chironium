import { useState } from "react";

import { deleteResource, type Schedule } from "@/features/scheduling/api/scheduling-api";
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
function hoursSummary(schedule: Schedule): string {
  if (schedule.workingHours.length === 0) {
    return schedule.kind === "STAFF" ? m.scheduling_hours_none() : m.scheduling_hours_always();
  }
  return WEEKDAYS.flatMap((weekday) => {
    const windows = hoursOn(schedule.workingHours, weekday);
    if (windows.length === 0) {
      return [];
    }
    const times = windows.map(
      ({ startsAt, endsAt }) => `${startsAt.slice(0, 5)}–${endsAt.slice(0, 5)}`,
    );
    return [`${formatDay(weekdayDate(weekday), "EEE")} ${times.join(", ")}`];
  }).join(" · ");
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
          description={m.scheduling_resource_delete_desc()}
          onDelete={(organizationId) => deleteResource(organizationId, deleting.id)}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </>
  );
}
