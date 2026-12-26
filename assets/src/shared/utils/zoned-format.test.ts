import { expect, it } from "vitest";

import { formatStart } from "./zoned-format";

it("writes an appointment's start in full, in the organization's time zone", () => {
  expect(formatStart("2027-01-04T09:00:00Z", "Europe/Madrid")).toBe(
    "Monday, January 4, 2027, 10:00",
  );
});
