import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { fetchCalendarTimes } from "@/features/scheduling/api/availability-api";
import type { Schedule } from "@/features/scheduling/api/setup-api";

import { useCalendarTimes } from "./use-calendar-times";

vi.mock("@/shared/session/use-org", () => ({
  useOrg: () => ({ selectedOrg: { id: "org", timezone: "UTC", schedulingEnabled: true } }),
}));
vi.mock("@/features/scheduling/api/availability-api", () => ({ fetchCalendarTimes: vi.fn() }));

it("requests one week of availability once for all editable schedules", async () => {
  const client = new QueryClient();
  const staff = { id: "staff", manageable: true } as Schedule;
  const room = { id: "room", manageable: true } as Schedule;
  const colleague = { id: "other", manageable: false } as Schedule;
  vi.mocked(fetchCalendarTimes).mockResolvedValue([]);

  const { result, unmount } = renderHook(
    () => useCalendarTimes([staff, room, staff, colleague], "2027-01-04"),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(fetchCalendarTimes).toHaveBeenCalledExactlyOnceWith("org", {
    scheduleIds: ["room", "staff"],
    from: "2027-01-04",
  });
  unmount();
  client.clear();
});
