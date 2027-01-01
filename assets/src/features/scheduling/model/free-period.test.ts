import { expect, it } from "vitest";

import { freePeriod } from "./free-period";

it.each([
  [0, 1440, "All day"],
  [0, 600, "Until 10:00"],
  [660, 1440, "From 11:00"],
  [540, 780, "09:00–13:00"],
])("writes free time from minute %i to %i as %s", (start, end, text) => {
  expect(freePeriod({ start, end })).toBe(text);
});
