import { expect, it } from "vitest";

import { closurePeriod } from "./closure-period";

const period = (startsAt: string, endsAt: string) =>
  closurePeriod({ startsAt, endsAt }, "Europe/Madrid");

it("writes whole days without times, and names the last day that is closed", () => {
  expect(period("2026-12-28T23:00:00Z", "2026-12-29T23:00:00Z")).toBe("29 Dec 2026");
  expect(period("2026-12-28T23:00:00Z", "2027-01-02T23:00:00Z")).toBe("29 Dec 2026 – 2 Jan 2027");
});

it("writes the times of part of a day", () => {
  expect(period("2026-12-29T08:00:00Z", "2026-12-29T12:00:00Z")).toBe(
    "29 Dec 2026, 09:00 – 29 Dec 2026, 13:00",
  );
});
