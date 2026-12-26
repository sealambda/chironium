import { expect, it } from "vitest";

import type { SchedulingSetup } from "@/features/scheduling/api/scheduling-api";

import { bookingChoices, offeredServices } from "./booking-choices";

const schedule = (id: string, kind: string, manageable = true, bookable = true) => ({
  id,
  kind,
  name: id,
  manageable,
  bookable,
  practitioner: null,
  workingHours: [],
});
const service = { id: "yoga", schedules: [{ id: "ana" }, { id: "ben" }, { id: "room" }] };
const setup = (...schedules: ReturnType<typeof schedule>[]) =>
  ({ services: [service], schedules }) as unknown as SchedulingSetup;

it("offers anyone first to someone who may book everybody", () => {
  const all = setup(schedule("ben", "STAFF"), schedule("ana", "STAFF"));
  const choices = bookingChoices(all, all.services[0], "");
  expect(choices.staffOptions.map((option) => option.value)).toEqual(["anyone", "ana", "ben"]);
  expect(choices.scheduleId).toBeUndefined();
});

it("offers a practitioner only their own schedule", () => {
  const own = setup(schedule("ana", "STAFF"), schedule("ben", "STAFF", false));
  const choices = bookingChoices(own, own.services[0], "ben");
  expect(choices.staffOptions.map((option) => option.value)).toEqual(["ana"]);
  expect(choices.scheduleId).toBe("ana");
});

it("picks the only practitioner of a service, who may be the one booking", () => {
  const alone = setup(schedule("ana", "STAFF"));
  const choices = bookingChoices(alone, alone.services[0], "");
  expect(choices.staffOptions.map((option) => option.value)).toEqual(["ana"]);
  expect(choices.scheduleId).toBe("ana");
});

it("books the room that was clicked", () => {
  const withRoom = setup(schedule("ana", "STAFF"), schedule("room", "ROOM"));
  expect(bookingChoices(withRoom, withRoom.services[0], "room").scheduleId).toBe("room");
});

it("leaves out services nobody can provide", () => {
  expect(offeredServices(setup(schedule("ana", "STAFF", true, false)), undefined)).toEqual([]);
  expect(offeredServices(setup(schedule("ana", "STAFF")), "other")).toEqual([]);
});
