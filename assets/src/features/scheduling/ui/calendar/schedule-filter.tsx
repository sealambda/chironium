import { CircleHelp, DoorOpen, Monitor, Users } from "lucide-react";

import type { Schedule } from "@/features/scheduling/api/setup-api";
import { scheduleName } from "@/features/scheduling/model/schedules";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectPositioner,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/select";
import { cn } from "@/shared/utils/utils";

interface ScheduleFilterProps {
  schedules: Schedule[];
  selected: Schedule;
  all: boolean;
  day: boolean;
  onChange: (value: string) => void;
}

export function ScheduleFilter({
  schedules,
  selected,
  all,
  day,
  onChange,
}: Readonly<ScheduleFilterProps>) {
  const resources = selected.kind !== "STAFF";
  const groups = [
    { kind: "STAFF", title: m.scheduling_practitioners(), icon: Users },
    { kind: "ROOM", title: m.scheduling_rooms(), icon: DoorOpen },
    { kind: "EQUIPMENT", title: m.scheduling_equipment(), icon: Monitor },
  ]
    .map((group) => ({ ...group, items: schedules.filter((s) => s.kind === group.kind) }))
    .filter((g) => g.items.length);
  const label = resources ? m.scheduling_all_resources() : m.scheduling_all_practitioners();
  if (schedules.length === 1) {
    return (
      <span className="min-w-0 truncate text-sm font-medium lg:max-w-52 lg:px-2">
        {scheduleName(selected)}
      </span>
    );
  }
  function picker(multiple: boolean) {
    const items = schedules.map((s) => ({ value: s.id, label: scheduleName(s) }));
    if (multiple) {
      items.unshift({ value: "all", label });
    }
    return (
      <Select
        value={multiple && all ? "all" : selected.id}
        onValueChange={(v) => onChange(String(v))}
        items={items}
      >
        <SelectTrigger className="w-full" aria-label={m.scheduling_shown_schedule()}>
          <SelectValue />
        </SelectTrigger>
        <SelectPositioner>
          <SelectContent>
            {multiple ? <SelectItem value="all">{label}</SelectItem> : null}
            {groups.map(({ title, kind, items: options, icon: Icon }) => (
              <SelectGroup key={kind}>
                {resources ? <SelectLabel>{title}</SelectLabel> : null}
                {options.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    <span className="flex items-center gap-2">
                      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      {scheduleName(option)}
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </SelectPositioner>
      </Select>
    );
  }
  return (
    <>
      <div className={cn("w-full lg:w-52", day && "lg:hidden")}>{picker(false)}</div>
      {day ? <div className="hidden w-52 lg:block">{picker(true)}</div> : null}
    </>
  );
}

export function CalendarLegend() {
  const items = [
    [m.scheduling_available(), "bg-card border-border"],
    [m.scheduling_unavailable(), "bg-foreground/5 border-border"],
    [m.scheduling_status_booked(), "bg-info-muted border-info/30"],
    [m.scheduling_completed(), "bg-success-muted border-success/30"],
    [m.scheduling_full(), "bg-warning-muted border-warning/50"],
    [m.scheduling_buffer(), "bg-warning-muted border-dashed border-warning"],
  ] as const;
  return (
    <div className="hidden h-10 items-center gap-x-3 text-xs text-muted-foreground lg:flex">
      {items.map(([label, color]) => (
        <span key={label} className="inline-flex items-center gap-1.5">
          <span className={cn("size-3 rounded-sm border", color)} aria-hidden />
          {label}
        </span>
      ))}
      <Popover>
        <PopoverTrigger
          render={
            <Button size="icon-sm" variant="ghost" aria-label={m.scheduling_calendar_help()} />
          }
        >
          <CircleHelp aria-hidden />
        </PopoverTrigger>
        <PopoverContent className="text-sm">{m.scheduling_hint()}</PopoverContent>
      </Popover>
    </div>
  );
}
