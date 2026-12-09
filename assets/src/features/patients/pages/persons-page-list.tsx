import { Link } from "@tanstack/react-router";
import type { RowSelectionState } from "@tanstack/react-table";
import { Search, Users } from "lucide-react";
import type * as React from "react";

import type { PatientListItem } from "@/features/patients/api/persons-api";
import { PatientTable } from "@/features/patients/ui/patient-table";
import { PersonCard } from "@/features/patients/ui/person-card";
import * as m from "@/paraglide/messages";
import { Checkbox } from "@/shared/ui/checkbox";
import { EmptyState } from "@/shared/ui/empty-state";
import { formatPersonName } from "@/shared/utils/person-utils";

export function PatientList({
  items,
  isEmpty,
  filterEmptyState,
  hideFinishedPlans,
  onAdd,
  onClearFilters,
  onShowFinishedPlans,
  rowSelection,
  onRowSelectionChange,
}: Readonly<{
  items: PatientListItem[];
  isEmpty: boolean;
  filterEmptyState: "search" | "filters";
  hideFinishedPlans: boolean;
  onAdd: () => void;
  onClearFilters: () => void;
  onShowFinishedPlans: () => void;
  rowSelection: RowSelectionState;
  onRowSelectionChange: React.Dispatch<React.SetStateAction<RowSelectionState>>;
}>) {
  if (isEmpty) {
    return (
      <EmptyState
        icon={Users}
        title={m.patients_empty()}
        description={m.patients_empty_desc()}
        actions={[
          {
            label: m.patient_add(),
            testId: "patients-new-button-empty",
            onAction: onAdd,
          },
        ]}
      />
    );
  }

  if (items.length === 0) {
    if (filterEmptyState === "filters") {
      const actions = [
        {
          label: m.patients_filters_clear(),
          testId: "patients-clear-filters-button",
          onAction: onClearFilters,
        },
      ];

      if (hideFinishedPlans) {
        actions.push({
          label: m.patients_filters_show_finished(),
          testId: "patients-show-finished-plans-button",
          onAction: onShowFinishedPlans,
        });
      }

      return (
        <EmptyState icon={Search} title={m.patients_filters_no_active_plans()} actions={actions} />
      );
    }

    return <EmptyState icon={Search} title={m.patients_no_results()} />;
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Mobile: stacked cards with bulk selection */}
      <div className="flex flex-col gap-3 lg:hidden">
        {items.map((item) => {
          const id = item.person.id;
          const name = formatPersonName(item.person.name);
          return (
            <div key={id} className="relative">
              <Checkbox
                aria-label={m.patients_select_row_aria({ name })}
                checked={Boolean(rowSelection[id])}
                className="absolute top-4 right-4 z-10"
                onCheckedChange={(value) => {
                  const selected = Boolean(value);
                  onRowSelectionChange((prev) => {
                    if (selected) {
                      return { ...prev, [id]: true };
                    }
                    const next = { ...prev };
                    delete next[id];
                    return next;
                  });
                }}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <Link to="/patients/$personId" params={{ personId: id }} className="block min-w-0">
                <PersonCard item={item} />
              </Link>
            </div>
          );
        })}
      </div>

      {/* Desktop: data table */}
      <div className="hidden lg:block">
        <PatientTable
          items={items}
          rowSelection={rowSelection}
          onRowSelectionChange={onRowSelectionChange}
        />
      </div>
    </div>
  );
}
