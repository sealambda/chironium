import { Plus } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/shared/ui/button";

interface SettingsSectionProps {
  title: string;
  description: string;
  addLabel?: string;
  onAdd?: () => void;
  empty: string;
  isEmpty: boolean;
  children: ReactNode;
}

/** A titled list of settings with an optional add button. */
export function SettingsSection({
  title,
  description,
  addLabel,
  onAdd,
  empty,
  isEmpty,
  children,
}: Readonly<SettingsSectionProps>) {
  return (
    <section className="flex flex-col gap-3 border-t pt-5" aria-label={title}>
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {addLabel ? (
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus data-icon="inline-start" aria-hidden />
            {addLabel}
          </Button>
        ) : null}
      </div>
      {isEmpty ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y rounded-lg border">{children}</ul>
      )}
    </section>
  );
}

interface SettingsRowProps {
  title: string;
  detail: ReactNode;
  /** Something the owner should fix. */
  warning?: string | undefined;
  children: ReactNode;
}

export function SettingsRow({ title, detail, warning, children }: Readonly<SettingsRowProps>) {
  return (
    <li
      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
      data-testid="settings-row"
    >
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
        <p className="font-medium wrap-anywhere">{title}</p>
        <div className="mt-1 text-sm text-muted-foreground">{detail}</div>
        {warning ? <p className="text-sm text-warning-muted-foreground">{warning}</p> : null}
      </div>
      <div className="flex flex-wrap gap-1">{children}</div>
    </li>
  );
}
