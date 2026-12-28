import { describe, expect, it } from "vitest";

import type { SeriesOccurrence } from "@/features/scheduling/api/availability-api";

import { overlapsSeries, seriesStarts } from "./series";
import {
  hasVideoLinks,
  isValidService,
  isVideoLink,
  missingVideoLinks,
  toServiceForm,
  toServiceInput,
} from "./service-form";
import { areValidHours, copyMondayToWeekdays, nextPeriod } from "./weekly-hours";

const morning = (weekday: number) => ({ weekday, startsAt: "09:00", endsAt: "13:00" });

describe("weekly hours", () => {
  it("accepts two periods on a day, and refuses overlaps and reversed periods", () => {
    const afternoon = { weekday: 1, startsAt: "13:00", endsAt: "18:00" };
    expect(areValidHours([afternoon, morning(1)])).toBe(true);
    expect(areValidHours([morning(1), { ...afternoon, startsAt: "12:00" }])).toBe(false);
    expect(areValidHours([{ ...morning(1), endsAt: "09:00" }])).toBe(false);
  });

  it("suggests an unoccupied period and rejects malformed 24-hour times", () => {
    const occupied = { ...morning(1), endsAt: "18:00" };
    expect(nextPeriod([occupied], 1)).toEqual({ weekday: 1, startsAt: "18:00", endsAt: "22:00" });
    expect(nextPeriod([{ weekday: 1, startsAt: "00:00", endsAt: "23:59" }], 1)).toBeNull();
    for (const endsAt of ["24:00", "12:60", "13:", "13:00x"]) {
      expect(areValidHours([{ ...occupied, endsAt }])).toBe(false);
    }
  });
  it("copies Monday over the other weekdays and keeps the weekend", () => {
    const other = { weekday: 3, startsAt: "15:00", endsAt: "16:00" };
    expect(copyMondayToWeekdays([morning(1), other, morning(6)])).toEqual(
      [1, 2, 3, 4, 5, 6].map(morning),
    );
  });
});

describe("service form", () => {
  it("starts with the default booking rules", () => {
    expect(toServiceInput({ ...toServiceForm(null), name: " Yoga " })).toMatchObject({
      name: "Yoga",
      places: 1,
      minimumNoticeMinutes: 120,
      cancellationNoticeMinutes: 1440,
      horizonDays: 60,
    });
  });

  it("refuses a missing name, numbers out of range, and half places", () => {
    const form = { ...toServiceForm(null), name: "Yoga" };
    expect(isValidService(form)).toBe(true);
    expect(isValidService({ ...form, name: " " })).toBe(false);
    expect(isValidService({ ...form, durationMinutes: "0" })).toBe(false);
    expect(isValidService({ ...form, places: "1.5" })).toBe(false);
    // The server refuses these too.
    expect(isValidService({ ...form, places: "501" })).toBe(false);
    expect(isValidService({ ...form, durationMinutes: "721" })).toBe(false);
    expect(isValidService({ ...form, cleanupMinutes: "241" })).toBe(false);
    expect(isValidService({ ...form, minimumNoticeHours: "0.5" })).toBe(true);
  });

  it("needs a video link for each chosen practitioner, only while online", () => {
    const form = { ...toServiceForm(null), online: true, scheduleIds: ["meier", "room"] };
    const staffIds = ["meier", "rossi"];
    expect(hasVideoLinks(form, staffIds)).toBe(false);
    expect(hasVideoLinks({ ...form, online: false }, staffIds)).toBe(true);
    const linked = { ...form, videoLinks: { meier: " https://zoom.example.com/j/1?pwd=a " } };
    expect(hasVideoLinks(linked, staffIds)).toBe(true);
  });

  it("names the practitioners who can't be booked online without a video link", () => {
    const schedule = (id: string, kind: "STAFF" | "ROOM" = "STAFF", bookable = true) => ({
      id,
      kind,
      bookable,
      name: id,
      practitioner: null,
    });
    const service = {
      online: true,
      schedules: ["meier", "rossi", "away", "room"].map((id) => ({ id })),
      videoLinks: [{ scheduleId: "meier", url: "https://zoom.example.com/j/1" }],
    };
    const schedules = [
      schedule("meier"),
      schedule("rossi"),
      schedule("away", "STAFF", false),
      schedule("room", "ROOM"),
      schedule("not chosen"),
    ];
    expect(missingVideoLinks(service, schedules)).toEqual(["rossi"]);
    expect(missingVideoLinks({ ...service, online: false }, schedules)).toEqual([]);
  });

  it("accepts only secure links, and saves those of practitioners not chosen now", () => {
    expect(isVideoLink("http://zoom.example.com/j/1")).toBe(false);
    expect(isVideoLink("https://zoom.example.com@evil.example")).toBe(false);
    const videoLinks = { meier: " https://zoom.example.com/j/1 ", rossi: "zoom" };
    expect(toServiceInput({ ...toServiceForm(null), videoLinks }).videoLinks).toEqual([
      { scheduleId: "meier", url: "https://zoom.example.com/j/1" },
    ]);
  });
});

it("books free and replaced dates of a series, and skips the rest", () => {
  const occurrences = [
    { date: "2026-01-12", startsAt: "a", status: "FREE" },
    { date: "2026-01-19", startsAt: "b", status: "TAKEN" },
    { date: "2026-01-26", startsAt: "c", status: "CLOSED" },
  ] as SeriesOccurrence[];
  expect(seriesStarts(occurrences, { "2026-01-26": "d" })).toEqual(["a", "d"]);
});

it("never offers a series one of its own times again", () => {
  const starts = ["2026-01-12T10:00:00Z", "2026-01-19T10:00:00Z"];
  expect(overlapsSeries("2026-01-19T10:00:00Z", starts, 60)).toBe(true);
  expect(overlapsSeries("2026-01-19T09:15:00Z", starts, 60)).toBe(true);
  expect(overlapsSeries("2026-01-19T11:00:00Z", starts, 60)).toBe(false);
});
