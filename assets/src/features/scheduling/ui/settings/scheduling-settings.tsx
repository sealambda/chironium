import { ExternalLink } from "lucide-react";

import { useSchedulingSetup } from "@/features/scheduling/hooks/use-scheduling";
import * as m from "@/paraglide/messages";
import type { OrganizationRecord } from "@/shared/session/organizations-api";
import { Badge } from "@/shared/ui/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";

import { ClosuresSection } from "./closures-section";
import { SchedulesSection } from "./schedules-section";
import { ServicesSection } from "./services-section";

interface SchedulingSettingsProps {
  organization: OrganizationRecord;
  canManage: boolean;
}

/** Services, rooms, weekly hours and closures. Whether scheduling is on is read-only here. */
export function SchedulingSettings({ organization, canManage }: Readonly<SchedulingSettingsProps>) {
  const { data: setup } = useSchedulingSetup();
  const isOn = organization.schedulingEnabled;
  if (!canManage) {
    return null;
  }

  return (
    <Card data-testid="scheduling-settings">
      <CardHeader>
        <CardTitle>{m.scheduling_settings_title()}</CardTitle>
        <CardAction>
          <Badge variant={isOn ? "success" : "outline"}>
            {isOn ? m.scheduling_settings_on() : m.scheduling_settings_off()}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-8">
        <p className="text-sm text-muted-foreground">
          {isOn ? m.scheduling_settings_on_desc() : m.scheduling_settings_off_desc()}
        </p>
        {isOn ? <BookingPageLink slug={organization.slug} /> : null}
        {isOn && !setup ? <Skeleton className="h-40 w-full" /> : null}
        {isOn && setup ? (
          <>
            <ServicesSection setup={setup} />
            <SchedulesSection
              title={m.scheduling_hours_title()}
              description={m.scheduling_hours_desc()}
              schedules={setup.schedules.filter(
                (schedule) => schedule.kind === "STAFF" && schedule.bookable,
              )}
            />
            <SchedulesSection
              title={m.scheduling_resources_title()}
              description={m.scheduling_resources_desc()}
              schedules={setup.schedules.filter((schedule) => schedule.kind !== "STAFF")}
              editable={true}
            />
            <ClosuresSection schedules={setup.schedules} />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function BookingPageLink({ slug }: Readonly<{ slug: string }>) {
  const url = `${globalThis.location.origin}/book/${slug}`;
  return (
    <p className="text-sm">
      {m.scheduling_booking_page()}{" "}
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 break-all text-primary underline underline-offset-4"
      >
        {url}
        <ExternalLink className="size-3.5 shrink-0" aria-hidden />
      </a>
    </p>
  );
}
