import { useDeferredValue, useState } from "react";

import type { PatientOption } from "@/features/scheduling/api/scheduling-api";
import { usePatientSearch } from "@/features/scheduling/hooks/use-scheduling";
import * as m from "@/paraglide/messages";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/combobox";

interface PatientPickerProps {
  value: PatientOption | null;
  onChange: (patient: PatientOption | null) => void;
}

/** Finds a patient by name. */
export function PatientPicker({ value, onChange }: Readonly<PatientPickerProps>) {
  const [search, setSearch] = useState("");
  // Once a patient is chosen, the input holds their name, which is not a search.
  const term = useDeferredValue(search === value?.name ? "" : search.trim());
  const { data = [], isFetching } = usePatientSearch(term);

  return (
    <Combobox
      items={data}
      // The server already searched.
      filter={null}
      value={value}
      onValueChange={(next: PatientOption | null) => onChange(next)}
      onInputValueChange={setSearch}
      itemToStringLabel={(patient: PatientOption) => patient.name}
      isItemEqualToValue={(a: PatientOption, b: PatientOption) => a.id === b.id}
    >
      <ComboboxInput
        placeholder={m.scheduling_patient_placeholder()}
        aria-label={m.scheduling_patient()}
        showClear={value !== null}
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {isFetching ? m.common_loading() : m.scheduling_patient_none()}
        </ComboboxEmpty>
        <ComboboxList>
          {(patient: PatientOption) => (
            <ComboboxItem key={patient.id} value={patient}>
              {patient.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
