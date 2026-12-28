import type { SeriesScope } from "@/features/scheduling/api/appointments-api";
import * as m from "@/paraglide/messages";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

/** Whether a change applies to one appointment of a series, or to all later ones too. */
export function ScopeChoice({
  value,
  onChange,
}: Readonly<{ value: SeriesScope; onChange: (scope: SeriesScope) => void }>) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{m.scheduling_scope_label()}</p>
      <ToggleGroup value={value} onValueChange={(next) => onChange(next as SeriesScope)}>
        <ToggleGroupItem value="ONE">{m.scheduling_scope_one()}</ToggleGroupItem>
        <ToggleGroupItem value="LATER">{m.scheduling_scope_later()}</ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
