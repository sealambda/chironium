import { useState } from "react";

import { deleteService } from "@/features/scheduling/api/services-api";
import type { SchedulingSetup, Service } from "@/features/scheduling/api/setup-api";
import { scheduleName } from "@/features/scheduling/model/schedules";
import { missingVideoLinks } from "@/features/scheduling/model/service-form";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";

import { ConfirmDeleteDialog } from "./confirm-delete-dialog";
import { ServiceDialog } from "./service-dialog";
import { SettingsRow, SettingsSection } from "./settings-section";

function videoLinkWarning(service: Service, setup: SchedulingSetup) {
  const names = missingVideoLinks(service, setup.schedules);
  return names.length > 0
    ? m.scheduling_video_links_missing({ names: names.join(", ") })
    : undefined;
}

export function ServicesSection({ setup }: Readonly<{ setup: SchedulingSetup }>) {
  // `null` as the service means a new one.
  const [editing, setEditing] = useState<{ service: Service | null } | null>(null);
  const [deleting, setDeleting] = useState<Service | null>(null);
  const names = new Map(setup.schedules.map((schedule) => [schedule.id, scheduleName(schedule)]));

  // The dialogs sit outside the section, which shows no children while the list is empty.
  return (
    <>
      <SettingsSection
        title={m.scheduling_services()}
        description={m.scheduling_services_desc()}
        addLabel={m.scheduling_service_add()}
        onAdd={() => setEditing({ service: null })}
        empty={m.scheduling_services_empty()}
        isEmpty={setup.services.length === 0}
      >
        {setup.services.map((service) => (
          <SettingsRow
            key={service.id}
            title={service.name}
            detail={[
              m.scheduling_minutes({ count: service.durationMinutes }),
              ...(service.places > 1 ? [m.scheduling_places({ count: service.places })] : []),
              ...(service.online ? [m.scheduling_online()] : []),
              ...(service.staffOnly ? [m.scheduling_staff_only()] : []),
              service.schedules
                .flatMap(({ id }) => names.get(id) ?? [])
                .sort((a, b) => a.localeCompare(b))
                .join(", ") || m.scheduling_service_nobody(),
            ].join(" · ")}
            warning={videoLinkWarning(service, setup)}
          >
            <Button size="sm" variant="ghost" onClick={() => setEditing({ service })}>
              {m.scheduling_edit()}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDeleting(service)}>
              {m.common_delete()}
            </Button>
          </SettingsRow>
        ))}
      </SettingsSection>
      {editing ? (
        <ServiceDialog
          service={editing.service}
          schedules={setup.schedules}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {deleting ? (
        <ConfirmDeleteDialog
          name={deleting.name}
          description={m.scheduling_service_delete_desc()}
          onDelete={(organizationId) => deleteService(organizationId, deleting.id)}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </>
  );
}
