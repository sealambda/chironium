import { useDeferredValue, useState } from "react";

import type { PatientOption } from "@/features/scheduling/api/patient-search-api";
import { usePatientSearch } from "@/features/scheduling/hooks/use-scheduling";
import { LoadError } from "@/features/scheduling/ui/load-error";
import * as m from "@/paraglide/messages";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/combobox";
import { formatDay } from "@/shared/utils/zoned-format";

interface PatientPickerProps {
  value: PatientOption | null;
  excludedIds?: string[];
  onChange: (patient: PatientOption | null) => void;
}

function identity(item: PatientOption) {
  const birth = item.birthDate ? formatDay(item.birthDate, "d MMM yyyy") : null;
  const ref = item.reference ? m.scheduling_patient_reference({ reference: item.reference }) : null;
  return [birth, item.contact, ref].filter(Boolean).join(" · ");
}

function patientLabel(patient: PatientOption) {
  return [patient.name, identity(patient)].filter(Boolean).join(" · ");
}

function distinguishPatients(items: PatientOption[]) {
  const labels = items.map((patient) => patientLabel(patient).toLocaleLowerCase());
  return items.map((item, index) => {
    const label = labels[index];
    if (!label || labels.indexOf(label) === labels.lastIndexOf(label)) {
      return item;
    }
    return { ...item, reference: item.id.slice(-8).toUpperCase() };
  });
}

export function PatientPicker({ value, onChange, excludedIds = [] }: Readonly<PatientPickerProps>) {
  const [search, setSearch] = useState("");
  const term = useDeferredValue(value && search === patientLabel(value) ? "" : search.trim());
  const { data = [], isFetching, isError, refetch } = usePatientSearch(term);
  const items = distinguishPatients(data.filter((item) => !excludedIds.includes(item.id)));

  return (
    <>
      <Combobox
        items={isError ? [] : items}
        // The server already searched.
        filter={null}
        value={value}
        onValueChange={(next: PatientOption | null) => onChange(next)}
        onInputValueChange={setSearch}
        itemToStringLabel={patientLabel}
        isItemEqualToValue={(a: PatientOption, b: PatientOption) => a.id === b.id}
      >
        <ComboboxInput
          placeholder={m.scheduling_patient_placeholder()}
          aria-label={m.scheduling_patient()}
          showClear={value !== null}
        />
        <ComboboxContent>
          {!isError ? (
            <ComboboxEmpty>
              {isFetching ? m.common_loading() : m.scheduling_patient_none()}
            </ComboboxEmpty>
          ) : null}
          {items.some((item) => item.reference) ? (
            <p className="px-3 py-2 text-xs text-muted-foreground">
              {m.scheduling_duplicate_patient()}
            </p>
          ) : null}
          <ComboboxList>
            {(patient: PatientOption) => (
              <ComboboxItem key={patient.id} value={patient}>
                <span className="flex flex-col">
                  <span>{patient.name}</span>
                  {identity(patient) ? (
                    <span className="text-xs text-muted-foreground">{identity(patient)}</span>
                  ) : null}
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {isError ? (
        <LoadError message={m.scheduling_lookup_error()} onRetry={() => void refetch()} />
      ) : null}
    </>
  );
}
