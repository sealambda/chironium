import { expect, it } from "vitest";

import { currentSchedules } from "./schedules";

const allocation = (id: string, kind: string, active: boolean) => ({
  active,
  schedule: { id, kind },
});
const ids = (allocations: ReturnType<typeof allocation>[]) =>
  currentSchedules(allocations).map((schedule) => schedule.id);

it("names only the practitioner an appointment was moved to", () => {
  expect(ids([allocation("ana", "STAFF", false), allocation("ben", "STAFF", true)])).toEqual([
    "ben",
  ]);
});

it("keeps the last practitioner and room of a cancelled appointment", () => {
  const history = [
    allocation("ana", "STAFF", false),
    allocation("room", "ROOM", false),
    allocation("ben", "STAFF", false),
  ];
  expect(ids(history)).toEqual(["ben", "room"]);
});
