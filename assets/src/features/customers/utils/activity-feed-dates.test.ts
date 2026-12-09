import { afterEach, describe, expect, it, vi } from "vitest";

import {
  calendarDateToIso,
  formatDayLabelFromIso,
  toIsoDateString,
} from "@/features/customers/utils/activity-feed-dates";
import * as m from "@/paraglide/messages";

describe("activity feed ISO date", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the local date, not the UTC date", () => {
    // Local midnight is the previous day in UTC east of UTC (Vitest runs in Europe/Madrid).
    const localMidnight = new Date(2026, 9, 20).toISOString();

    expect(toIsoDateString(localMidnight)).toBe("2026-10-20");
  });

  it("returns the day in the organization's time zone when given one", () => {
    // 01:00 on 21 October in Kiritimati (UTC+14), still 20 October in Madrid.
    expect(toIsoDateString("2026-10-20T11:00:00Z", "Pacific/Kiritimati")).toBe("2026-10-21");
  });

  it("places a calendar date at midnight in the organization's time zone", () => {
    // UTC midnight would show as the previous day for anyone west of UTC.
    expect(calendarDateToIso("2026-10-20", "America/New_York")).toBe("2026-10-20T04:00:00.000Z");
    expect(calendarDateToIso("2026-10-20", undefined)).toBe(new Date(2026, 9, 20).toISOString());
  });

  it("keeps a plain date as is", () => {
    expect(toIsoDateString("2026-10-20")).toBe("2026-10-20");
  });

  it("counts days from today in the organization's time zone", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T13:00:00Z")); // Kiritimati is already on 10 December.

    const event = "2026-12-09T09:00:00Z"; // 23:00 on 9 December in Kiritimati.

    expect(formatDayLabelFromIso(event)).toBe(m.activity_today());
    expect(formatDayLabelFromIso(event, "Pacific/Kiritimati")).toBe("1 day ago");
  });
});
