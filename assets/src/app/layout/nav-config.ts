import { BellRing, CalendarDays, ClipboardList, Settings, Users } from "lucide-react";
import type { ComponentType } from "react";

import * as m from "@/paraglide/messages";
import type { OrgModule } from "@/shared/session/org-modules";

export interface NavItem {
  to: string;
  label: () => string;
  icon: ComponentType<{ className?: string }>;
  /** Shows the number of pending items next to the label. */
  showsPendingCount?: boolean;
  requiredModule?: OrgModule;
}

export const navItems: NavItem[] = [
  {
    to: "/patients",
    label: m.nav_patients,
    icon: Users,
  },
  {
    to: "/schedule",
    label: m.nav_schedule,
    icon: CalendarDays,
    requiredModule: "scheduling",
  },
  {
    to: "/pending",
    label: m.nav_pending,
    icon: BellRing,
    showsPendingCount: true,
  },
  {
    to: "/questionnaires",
    label: m.nav_questionnaires,
    icon: ClipboardList,
  },
  {
    to: "/settings",
    label: m.nav_settings,
    icon: Settings,
  },
];
