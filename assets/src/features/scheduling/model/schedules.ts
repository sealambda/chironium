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

interface Allocation<S> {
  active: boolean;
  schedule: S;
}

/**
 * Who and what an appointment is with: not those it was moved away from. A cancelled one
 * has no active allocation, so it shows the last of each kind. Expects the oldest first.
 */
export function currentSchedules<S extends { kind: string }>(allocations: Allocation<S>[]): S[] {
  const active = allocations.filter((allocation) => allocation.active);
  if (active.length > 0) {
    return active.map((allocation) => allocation.schedule);
  }
  return [...new Map(allocations.map(({ schedule }) => [schedule.kind, schedule])).values()];
}

export function byName(a: NamedSchedule, b: NamedSchedule): number {
  return scheduleName(a).localeCompare(scheduleName(b));
}
