import * as m from "@/paraglide/messages";
import { formatPersonName, type HumanName } from "@/shared/utils/person-utils";

interface NamedSchedule {
  name?: string | null;
  practitioner?: { name: HumanName[] | null } | null;
}

/** A practitioner's name, or that of the room or equipment. */
export function scheduleName(schedule: NamedSchedule): string {
  return schedule.practitioner
    ? formatPersonName(schedule.practitioner.name)
    : (schedule.name ?? m.common_unknown());
}

export function byName(a: NamedSchedule, b: NamedSchedule): number {
  return scheduleName(a).localeCompare(scheduleName(b));
}
