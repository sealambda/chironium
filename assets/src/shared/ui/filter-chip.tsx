import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/utils/utils";

interface FilterChipProps {
  icon: LucideIcon;
  active: boolean;
  activeClass?: string;
  onClick: () => void;
  children: ReactNode;
}

export function FilterChip({
  icon: Icon,
  active,
  activeClass = "border-primary/30 bg-primary/10 text-primary",
  onClick,
  children,
}: Readonly<FilterChipProps>) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex shrink-0 items-center justify-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-hidden",
        active
          ? activeClass
          : "border-border bg-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground",
      )}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      <span>{children}</span>
    </button>
  );
}
