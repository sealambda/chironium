import { UserPlus, XIcon } from "lucide-react";

import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";

interface PatientBulkActionBarProps {
  readonly selectedCount: number;
  /** Total matching patients to offer selecting; omit to hide the offer. */
  readonly selectAllCount?: number;
  readonly onSelectAll: () => void;
  /** True while the patients being acted on are still loading. */
  readonly reassignDisabled: boolean;
  readonly onReassign: () => void;
  readonly onClear: () => void;
}

export function PatientBulkActionBar({
  selectedCount,
  selectAllCount,
  onSelectAll,
  reassignDisabled,
  onReassign,
  onClear,
}: Readonly<PatientBulkActionBarProps>) {
  if (selectedCount < 1) {
    return null;
  }

  return (
    // A full-width panel with the action on its own row on phones, a centered pill from `sm` up.
    <div
      className="fixed inset-x-4 bottom-4 z-50 rounded-2xl border border-border/60 bg-card p-2 shadow-lg ring-1 ring-foreground/5 duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-2 sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:w-max sm:max-w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:rounded-full"
      data-state="open"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0 rounded-full text-muted-foreground"
            onClick={onClear}
            aria-label={m.patients_bulk_clear()}
            title={m.patients_bulk_clear()}
          >
            <XIcon className="size-4" />
          </Button>
          <p className="min-w-0 truncate text-sm font-medium text-foreground tabular-nums">
            {m.patients_bulk_selected({ count: selectedCount })}
          </p>
          {selectAllCount === undefined ? null : (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="ml-auto shrink-0 px-2 sm:ml-1 sm:px-0"
              onClick={onSelectAll}
              data-testid="patients-select-all-matching-button"
            >
              {m.patients_bulk_select_all_matching({ count: selectAllCount })}
            </Button>
          )}
        </div>
        <span aria-hidden className="hidden h-6 w-px shrink-0 bg-border sm:block" />
        <Button
          type="button"
          className="w-full shrink-0 px-4 font-semibold sm:w-auto sm:rounded-full"
          onClick={onReassign}
          disabled={reassignDisabled}
          aria-busy={reassignDisabled}
          data-testid="patients-reassign-button"
        >
          <UserPlus className="size-4 shrink-0" />
          {m.patients_bulk_reassign()}
        </Button>
      </div>
    </div>
  );
}
