import { isoToDateTimeInputParts } from "@/shared/utils/date-time-input";

import { gridMinute } from "./calendar-clock";

export interface Opening {
  startsAt: string;
  minute: number;
  services: string[];
}
export type Openings = Map<string, Opening[]>;

interface Availability {
  scheduleId: string;
  serviceId: string;
  times: string[];
}

export function calendarOpenings(
  availability: Availability[],
  timeZone: string,
  now: number,
): Openings {
  const byDay: Openings = new Map();
  for (const item of availability) {
    for (const startsAt of item.times) {
      if (Date.parse(startsAt) > now) {
        recordOpening(byDay, item, startsAt, timeZone);
      }
    }
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => a.minute - b.minute);
  }
  return byDay;
}

function recordOpening(
  byDay: Openings,
  params: { scheduleId: string; serviceId: string },
  startsAt: string,
  timeZone: string,
) {
  const { date, time } = isoToDateTimeInputParts(startsAt, timeZone);
  const key = `${params.scheduleId}:${date}`;
  const openings = byDay.get(key) ?? [];
  const existing = openings.find((item) => item.startsAt === startsAt);
  if (existing) {
    existing.services.push(params.serviceId);
  } else {
    openings.push({
      startsAt,
      minute: gridMinute(date, time, timeZone, startsAt),
      services: [params.serviceId],
    });
  }
  byDay.set(key, openings);
}
