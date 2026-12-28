import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

const SchedulePage = lazy(() =>
  import("@/features/scheduling/pages/schedule-page").then((m) => ({
    default: m.SchedulePage,
  })),
);

/** The appointments of the organization's practitioners and rooms. */
export const Route = createFileRoute("/_app/schedule")({
  component: SchedulePage,
});
