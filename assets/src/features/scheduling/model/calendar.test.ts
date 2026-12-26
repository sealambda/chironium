import { describe, expect, it } from "vitest";

import type { CalendarEntry, Closure, Schedule } from "@/features/scheduling/api/scheduling-api";

import {
  agenda,
  blockOn,
  freeBlocks,
  instantAt,
  openBlocks,
  slots,
  visibleHours,
} from "./calendar";

const timeZone = "Europe/Madrid";
// A Monday in winter, when Madrid is one hour ahead of UTC.
const date = "2026-01-12";

const staff = {
  id: "staff",
  kind: "STAFF",
  workingHours: [
    { weekday: 1, startsAt: "09:00:00", endsAt: "13:00:00" },
    { weekday: 1, startsAt: "14:00:00", endsAt: "18:00:00" },
  ],
} as Schedule;
const room = { id: "room", kind: "ROOM", workingHours: [] as unknown } as Schedule;

const closure = (scheduleId: string | null, startsAt: string, endsAt: string) =>
  ({ id: "closure", scheduleId, startsAt, endsAt, reason: null }) as Closure;
const entry = (startsAt: string, endsAt: string) =>
  ({ id: startsAt, scheduleId: "staff", startsAt, endsAt }) as CalendarEntry;

describe("openBlocks", () => {
  it("follows the weekly hours, with a break between two periods", () => {
    expect(openBlocks({ date, schedule: staff, closures: [], timeZone })).toEqual([
      { start: 540, end: 780 },
      { start: 840, end: 1080 },
    ]);
  });

  it("leaves out closures of the schedule and the organization, but not of others", () => {
    const closures = [
      closure("staff", "2026-01-12T08:00:00Z", "2026-01-12T09:00:00Z"),
      closure(null, "2026-01-12T13:00:00Z", "2026-01-13T13:00:00Z"),
      closure("room", "2026-01-12T10:00:00Z", "2026-01-12T11:00:00Z"),
    ];
    expect(openBlocks({ date, schedule: staff, closures, timeZone })).toEqual([
      { start: 600, end: 780 },
    ]);
  });

  it("keeps a room without hours always open, and staff without hours closed", () => {
    expect(openBlocks({ date, schedule: room, closures: [], timeZone })).toEqual([
      { start: 0, end: 1440 },
    ]);
    const idle = { ...staff, workingHours: [] } as Schedule;
    expect(openBlocks({ date, schedule: idle, closures: [], timeZone })).toEqual([]);
  });
});

describe("a day with an appointment", () => {
  const day = {
    date,
    schedule: staff,
    entries: [entry("2026-01-12T09:00:00Z", "2026-01-12T10:00:00Z")],
    closures: [],
    timeZone,
  };

  it("offers only what is not taken", () => {
    expect(freeBlocks(day)).toEqual([
      { start: 540, end: 600 },
      { start: 660, end: 780 },
      { start: 840, end: 1080 },
    ]);
  });

  it("lists appointments and free time in order", () => {
    expect(agenda(day).map((item) => [item.type, item.block.start])).toEqual([
      ["free", 540],
      ["entry", 600],
      ["free", 660],
      ["free", 840],
    ]);
  });

  it("lists an appointment at its own times, without setup and cleanup", () => {
    const appointment = { startsAt: "2026-01-12T09:00:00Z", endsAt: "2026-01-12T10:00:00Z" };
    const withCleanup = {
      ...entry(appointment.startsAt, "2026-01-12T10:15:00Z"),
      appointment,
    } as CalendarEntry;
    expect(agenda({ ...day, entries: [withCleanup] })[1]?.block).toEqual({ start: 600, end: 660 });
  });
});

it("clips a period that spans midnight to the day", () => {
  const night = { startsAt: "2026-01-11T22:00:00Z", endsAt: "2026-01-12T01:00:00Z" };
  expect(blockOn(date, night, timeZone)).toEqual({ start: 0, end: 120 });
});

it("cuts free time at half hours", () => {
  expect(slots([{ start: 550, end: 610 }])).toEqual([
    { start: 550, end: 570 },
    { start: 570, end: 600 },
    { start: 600, end: 610 },
  ]);
});

it("ignores always-open rooms when choosing the hours to show", () => {
  expect(visibleHours([{ start: 0, end: 1440 }])).toEqual({ from: 8, to: 18 });
  expect(
    visibleHours([
      { start: 0, end: 1440 },
      { start: 570, end: 1110 },
    ]),
  ).toEqual({ from: 9, to: 19 });
});

it("keeps the default hours of an always-open room that has a booking", () => {
  const open = [{ start: 0, end: 1440 }];
  expect(visibleHours(open, [{ start: 600, end: 660 }])).toEqual({ from: 8, to: 18 });
  expect(visibleHours(open, [{ start: 1140, end: 1200 }])).toEqual({ from: 8, to: 20 });
});

it("keeps the wall-clock time across the change to summer time", () => {
  expect(instantAt("2026-03-28", 600, timeZone)).toBe("2026-03-28T09:00:00.000Z");
  expect(instantAt("2026-03-30", 600, timeZone)).toBe("2026-03-30T08:00:00.000Z");
});
