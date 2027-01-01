import { expect, it } from "vitest";

import { calendarOpenings } from "./calendar-openings";

const startsAt = "2026-01-12T09:00:00Z";
const now = Date.parse("2026-01-12T08:00:00Z");
const yoga = { scheduleId: "ana", serviceId: "yoga", times: [startsAt] };
const consultation = { scheduleId: "ana", serviceId: "consultation" };

it("keeps each schedule separate in a single batch", () => {
  const openings = calendarOpenings([yoga, { ...yoga, scheduleId: "ben" }], "UTC", now);
  expect([...openings.keys()]).toEqual(["ana:2026-01-12", "ben:2026-01-12"]);
});

it("offers both services when their times coincide", () => {
  const openings = calendarOpenings([yoga, { ...consultation, times: [startsAt] }], "UTC", now);
  expect(openings.get("ana:2026-01-12")).toEqual([
    { startsAt, minute: 540, services: ["yoga", "consultation"] },
  ]);
});

it("treats an empty response as complete", () => {
  const openings = calendarOpenings([yoga, { ...consultation, times: [] }], "UTC", now);
  expect(openings.get("ana:2026-01-12")?.[0]?.services).toEqual(["yoga"]);
});
