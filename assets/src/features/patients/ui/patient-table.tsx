import { useNavigate } from "@tanstack/react-router";
import type { OnChangeFn, RowSelectionState } from "@tanstack/react-table";

import type { PatientListItem } from "@/features/patients/api/persons-api";
import { DataTable } from "@/shared/ui/data-table";

import { patientColumns } from "./patient-columns";

interface PatientTableProps {
  items: PatientListItem[];
  rowSelection: RowSelectionState;
  onRowSelectionChange: OnChangeFn<RowSelectionState>;
}

export function PatientTable({
  items,
  rowSelection,
  onRowSelectionChange,
}: Readonly<PatientTableProps>) {
  const navigate = useNavigate();

  return (
    <div className="overflow-hidden rounded-lg border">
      <DataTable
        columns={patientColumns}
        data={items}
        getRowId={(row) => row.person.id}
        rowSelection={rowSelection}
        onRowSelectionChange={onRowSelectionChange}
        enableRowSelection
        onRowClick={(item) =>
          navigate({
            to: "/patients/$personId",
            params: { personId: item.person.id },
          })
        }
      />
    </div>
  );
}
