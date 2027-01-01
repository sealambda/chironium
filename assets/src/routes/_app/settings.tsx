import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

const SettingsPage = lazy(() =>
  import("@/features/org/pages/settings-page").then((m) => ({
    default: m.SettingsPage,
  })),
);

export const Route = createFileRoute("/_app/settings")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: "members" | "scheduling" | "plans" } => {
    const { tab } = search;
    return tab === "members" || tab === "scheduling" || tab === "plans" ? { tab } : {};
  },
  component: SettingsPage,
});
