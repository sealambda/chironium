import { ChevronDown, ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";

interface SectionProps {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  collapsible?: boolean;
  defaultExpanded?: boolean;
}

export function DetailSection({
  title,
  action,
  children,
  collapsible = false,
  defaultExpanded = true,
}: Readonly<SectionProps>) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex h-8 items-center justify-between px-1">
        {collapsible ? (
          <button
            type="button"
            onClick={() => setIsExpanded((current) => !current)}
            className="flex items-center gap-1.5"
            aria-expanded={isExpanded}
          >
            <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
            {isExpanded ? (
              <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
            ) : (
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            )}
          </button>
        ) : (
          <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
        )}
        {action}
      </div>
      {isExpanded ? children : null}
    </section>
  );
}
