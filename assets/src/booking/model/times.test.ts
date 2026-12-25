import { expect, it } from "vitest";

import { nearestTimes, timesByDay } from "./times";

const at = (startsAt: string) => ({ startsAt });

it("groups times by the organization's date, not the UTC one", () => {
  const days = timesByDay(
    [at("2026-01-12T22:30:00Z"), at("2026-01-12T23:30:00Z")],
    "Europe/Madrid",
  );
  expect([...days.keys()]).toEqual(["2026-01-12", "2026-01-13"]);
});

it("offers the times closest to the one that was taken, in order", () => {
  const times = [
    at("2026-01-12T08:00:00Z"),
    at("2026-01-12T10:00:00Z"),
    at("2026-01-12T12:00:00Z"),
    at("2026-01-20T10:00:00Z"),
  ];
  expect(nearestTimes(times, "2026-01-12T11:00:00Z", 2)).toEqual([times[1], times[2]]);
});
