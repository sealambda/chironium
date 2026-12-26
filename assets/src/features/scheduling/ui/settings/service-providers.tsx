import type { Schedule } from "@/features/scheduling/api/scheduling-api";
import { byName, scheduleName } from "@/features/scheduling/model/schedules";
import { isVideoLink, type ServiceForm } from "@/features/scheduling/model/service-form";
import * as m from "@/paraglide/messages";
import { Checkbox } from "@/shared/ui/checkbox";
import { Field, FieldError, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

interface ServiceProvidersProps {
  form: ServiceForm;
  schedules: Schedule[];
  onChange: (changes: Partial<ServiceForm>) => void;
}

/** Where a service takes place, and who and what it needs. */
export function ServiceProviders({ form, schedules, onChange }: Readonly<ServiceProvidersProps>) {
  const available = schedules.filter(({ bookable }) => bookable).sort(byName);
  const groups = [
    { title: m.scheduling_practitioners(), kind: "STAFF" },
    { title: m.scheduling_rooms(), kind: "ROOM" },
    { title: m.scheduling_equipment(), kind: "EQUIPMENT" },
  ]
    .map(({ title, kind }) => ({
      title,
      options: available.filter((schedule) => schedule.kind === kind),
    }))
    .filter(({ options }) => options.length > 0);
  const hasStaff = available.some(
    ({ id, kind }) => kind === "STAFF" && form.scheduleIds.includes(id),
  );

  const toggle = (id: string, checked: boolean) =>
    onChange({
      scheduleIds: checked
        ? [...form.scheduleIds, id]
        : form.scheduleIds.filter((candidate) => candidate !== id),
    });

  return (
    <>
      <Field>
        <FieldLabel>{m.scheduling_where()}</FieldLabel>
        <ToggleGroup
          aria-label={m.scheduling_where()}
          value={form.online ? "ONLINE" : "IN_PERSON"}
          onValueChange={(next) => onChange({ online: next === "ONLINE" })}
        >
          <ToggleGroupItem value="IN_PERSON">{m.scheduling_in_person()}</ToggleGroupItem>
          <ToggleGroupItem value="ONLINE">{m.scheduling_online()}</ToggleGroupItem>
        </ToggleGroup>
      </Field>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-medium">{m.scheduling_service_provided_by()}</p>
          <p className="text-muted-foreground">{m.scheduling_service_needs_hint()}</p>
          {form.online ? (
            <p className="text-muted-foreground">{m.scheduling_video_link_hint()}</p>
          ) : null}
        </div>
        {hasStaff ? null : (
          <p className="text-sm text-warning-muted-foreground">
            {m.scheduling_service_needs_staff()}
          </p>
        )}
        {groups.map(({ title, options }) => (
          <fieldset key={title} className="flex flex-col gap-2">
            <legend className="mb-1 text-xs text-muted-foreground uppercase">{title}</legend>
            {options.map((schedule) => {
              const isChosen = form.scheduleIds.includes(schedule.id);
              return (
                <div key={schedule.id} className="flex flex-col gap-2">
                  <Field orientation="horizontal">
                    <Checkbox
                      id={`service-schedule-${schedule.id}`}
                      checked={isChosen}
                      onCheckedChange={(checked) => toggle(schedule.id, checked === true)}
                    />
                    <FieldLabel htmlFor={`service-schedule-${schedule.id}`}>
                      {scheduleName(schedule)}
                    </FieldLabel>
                  </Field>
                  {form.online && isChosen && schedule.kind === "STAFF" ? (
                    <VideoLinkField
                      name={scheduleName(schedule)}
                      value={form.videoLinks[schedule.id] ?? ""}
                      onChange={(link) =>
                        onChange({ videoLinks: { ...form.videoLinks, [schedule.id]: link } })
                      }
                    />
                  ) : null}
                </div>
              );
            })}
          </fieldset>
        ))}
      </div>
    </>
  );
}

interface VideoLinkFieldProps {
  name: string;
  value: string;
  onChange: (link: string) => void;
}

function VideoLinkField({ name, value, onChange }: Readonly<VideoLinkFieldProps>) {
  const isInvalid = value.trim() !== "" && !isVideoLink(value);
  return (
    <Field data-invalid={isInvalid} className="ps-6">
      <Input
        type="url"
        required
        maxLength={2000}
        aria-label={m.scheduling_video_link({ name })}
        aria-invalid={isInvalid}
        placeholder="https://zoom.us/j/1234567890"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {isInvalid ? <FieldError>{m.scheduling_video_link_invalid()}</FieldError> : null}
    </Field>
  );
}
