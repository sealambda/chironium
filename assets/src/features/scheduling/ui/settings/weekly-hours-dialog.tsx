import { Plus, X } from "lucide-react";
import { useState } from "react";

import { setWorkingHours } from "@/features/scheduling/api/schedules-api";
import type { Schedule, WorkingHours } from "@/features/scheduling/api/setup-api";
import { useSchedulingAction } from "@/features/scheduling/hooks/use-scheduling";
import { scheduleName } from "@/features/scheduling/model/schedules";
import {
  areValidHours,
  copyMondayToWeekdays,
  hoursOn,
  nextPeriod,
  WEEKDAYS,
  weekdayDate,
} from "@/features/scheduling/model/weekly-hours";
import { ActionError } from "@/features/scheduling/ui/action-error";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { FormDialog } from "@/shared/ui/form-dialog";
import { Input } from "@/shared/ui/input";
import { formatDay } from "@/shared/utils/zoned-format";

/** Edits when a practitioner, room or piece of equipment is available each week. */
export function WeeklyHoursDialog({
  schedule,
  onClose,
}: Readonly<{ schedule: Schedule; onClose: () => void }>) {
  const { run, error, busy } = useSchedulingAction();
  const [hours, setHours] = useState<WorkingHours[]>(() =>
    schedule.workingHours.map(({ weekday, startsAt, endsAt }) => ({
      weekday,
      startsAt: startsAt.slice(0, 5),
      endsAt: endsAt.slice(0, 5),
    })),
  );
  const isValid = areValidHours(hours);

  const change = (window: WorkingHours, changes: Partial<WorkingHours>) =>
    setHours((prev) => prev.map((item) => (item === window ? { ...item, ...changes } : item)));
  const add = (weekday: number) =>
    setHours((prev) => {
      const next = nextPeriod(prev, weekday);
      return next ? [...prev, next] : prev;
    });

  const save = async () => {
    const payload = hours.map((window) => ({
      ...window,
      startsAt: `${window.startsAt}:00`,
      endsAt: `${window.endsAt}:00`,
    }));
    if (await run((orgId) => setWorkingHours(orgId, schedule.id, payload), m.scheduling_saved())) {
      onClose();
    }
  };

  return (
    <FormDialog
      stickyFooter
      open={true}
      onOpenChange={(open) => !open && onClose()}
      title={m.scheduling_hours_of({ name: scheduleName(schedule) })}
      description={m.scheduling_hours_dialog_desc()}
      contentClassName="max-h-dvh overflow-y-auto sm:max-w-xl"
      onSubmit={save}
      submitDisabled={!isValid}
      saving={busy}
    >
      <ul className="divide-y">
        {WEEKDAYS.map((weekday) => {
          const day = formatDay(weekdayDate(weekday), "EEEE");
          const windows = hoursOn(hours, weekday);
          return (
            <li key={weekday} className="flex flex-wrap items-start gap-3 py-2">
              <span className="flex-1 pt-2 text-sm font-medium capitalize sm:w-24 sm:flex-none">
                {day}
              </span>
              {/* On phones the periods get their own row, so the times fit. */}
              <div className="order-last flex min-w-0 basis-full flex-col gap-2 sm:order-none sm:flex-1 sm:basis-0">
                {windows.length === 0 ? (
                  <span className="pt-2 text-sm text-muted-foreground">
                    {m.scheduling_closed()}
                  </span>
                ) : null}
                {windows.map((window, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <Input
                      placeholder="HH:mm"
                      maxLength={5}
                      aria-invalid={!areValidHours(windows)}
                      className="min-w-0 px-2 tabular-nums"
                      aria-label={m.scheduling_opens({ day: index ? `${day} ${index + 1}` : day })}
                      value={window.startsAt}
                      onChange={(event) => change(window, { startsAt: event.target.value })}
                    />
                    <span className="hidden sm:inline" aria-hidden>
                      –
                    </span>
                    <Input
                      placeholder="HH:mm"
                      maxLength={5}
                      aria-invalid={!areValidHours(windows)}
                      className="min-w-0 px-2 tabular-nums"
                      aria-label={m.scheduling_closes({ day: index ? `${day} ${index + 1}` : day })}
                      value={window.endsAt}
                      onChange={(event) => change(window, { endsAt: event.target.value })}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      aria-label={m.scheduling_hours_remove({
                        day: index ? `${day} ${index + 1}` : day,
                      })}
                      onClick={() => setHours((prev) => prev.filter((item) => item !== window))}
                    >
                      <X aria-hidden />
                    </Button>
                  </div>
                ))}
                {!areValidHours(windows) ? (
                  <p role="alert" className="text-sm text-destructive">
                    {day} · {m.scheduling_hours_invalid()}
                  </p>
                ) : null}
                {weekday === 1 && windows.length > 0 ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="link"
                      className="self-start px-0"
                      disabled={!areValidHours(windows)}
                      onClick={() => setHours(copyMondayToWeekdays)}
                    >
                      {m.scheduling_hours_copy()}
                    </Button>
                    <p className="text-xs text-muted-foreground">{m.scheduling_copy_warning()}</p>
                  </>
                ) : null}
              </div>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label={m.scheduling_hours_add({ day })}
                disabled={!areValidHours(windows) || !nextPeriod(hours, weekday)}
                onClick={() => add(weekday)}
              >
                <Plus aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>

      <ActionError message={error} />
    </FormDialog>
  );
}
