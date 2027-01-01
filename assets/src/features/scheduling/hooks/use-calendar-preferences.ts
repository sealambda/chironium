import { useState } from "react";

import type { SchedulingSetup } from "@/features/scheduling/api/setup-api";
import { useCurrentUser } from "@/shared/session/use-current-user";
import { useOrg } from "@/shared/session/use-org";

interface Preferences {
  view: "day" | "week";
  group: "staff" | "resources";
  staff?: string;
  resources?: string;
}

function read(key: string): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    return {
      view: saved.view === "week" ? "week" : "day",
      group: saved.group === "resources" ? "resources" : "staff",
      staff: saved.staff,
      resources: saved.resources,
    };
  } catch {
    return { view: "day", group: "staff" };
  }
}

export function useCalendarPreferences(setup: SchedulingSetup) {
  const { selectedOrg } = useOrg();
  const { user } = useCurrentUser();
  const key = ["schedule", user?.id, selectedOrg?.id].join(":");
  const [preferences, setPreferences] = useState(() => read(key));
  const group = setup.schedules.some((s) => s.bookable && s.kind !== "STAFF")
    ? preferences.group
    : "staff";
  function update(changes: Partial<Preferences>) {
    const next = { ...preferences, ...changes };
    setPreferences(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Private browsing can limit storage to the current page.
    }
  }
  return {
    view: preferences.view,
    group,
    preference: preferences[group],
    update,
    select: (id: string) => update({ [group]: id }),
  };
}
