import { useQuery } from "@tanstack/react-query";
import { CalendarX } from "lucide-react";

import { type BookingPage, fetchBookingPage } from "@/booking/api/booking-api";
import { useBookingFlow } from "@/booking/hooks/use-booking-flow";
import { BookingError } from "@/booking/ui/booking-error";
import { Confirmed } from "@/booking/ui/confirmed";
import { DetailsStep } from "@/booking/ui/details-step";
import { StepCard } from "@/booking/ui/step-card";
import { TimeStep } from "@/booking/ui/time-step";
import * as m from "@/paraglide/messages";
import { PortalMessage } from "@/portal/ui/portal-message";
import { PortalShell } from "@/portal/ui/portal-shell";
import { Button } from "@/shared/ui/button";
import { Loading } from "@/shared/ui/loading";
import { formatStart } from "@/shared/utils/zoned-format";

/** Service → practitioner → time → contact details → confirmed. */
export function BookingApp({ organization }: Readonly<{ organization: string }>) {
  const { data: page, isLoading } = useQuery({
    queryKey: ["page", organization],
    queryFn: () => fetchBookingPage(organization),
  });

  if (isLoading) {
    return <Loading />;
  }
  if (!page) {
    return (
      <PortalMessage
        icon={CalendarX}
        title={m.booking_unavailable_title()}
        body={m.booking_unavailable_body()}
      />
    );
  }
  return (
    <PortalShell organizationName={page.organizationName}>
      <BookingFlow organization={organization} page={page} />
    </PortalShell>
  );
}

function BookingFlow({
  organization,
  page: { services, timezone },
}: Readonly<{ organization: string; page: BookingPage }>) {
  const flow = useBookingFlow(organization, timezone);
  const { service, scheduleId, time } = flow;

  if (flow.confirmation && service) {
    return (
      <Confirmed
        confirmation={flow.confirmation}
        service={service}
        email={flow.details.email.trim()}
        timeZone={timezone}
        onRestart={() => flow.pickService(null)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{m.booking_title()}</h1>
      {services.length === 0 ? (
        <p>{m.booking_no_services()}</p>
      ) : (
        <StepCard
          title={m.scheduling_service()}
          summary={service?.name}
          onChange={() => flow.pickService(null)}
        >
          {services.map((option) => (
            <Button
              key={option.id}
              variant="outline"
              className="h-auto justify-between py-3 whitespace-normal"
              onClick={() => flow.pickService(option)}
            >
              <span>{option.name}</span>
              <span className="text-muted-foreground">
                {[
                  m.scheduling_minutes({ count: option.durationMinutes }),
                  ...(option.online ? [m.scheduling_online()] : []),
                ].join(" · ")}
              </span>
            </Button>
          ))}
        </StepCard>
      )}

      {service && service.practitioners.length > 1 ? (
        <PractitionerStep
          practitioners={service.practitioners}
          scheduleId={scheduleId}
          onPick={flow.pickPractitioner}
        />
      ) : null}

      {service && scheduleId !== undefined ? (
        <StepCard
          title={m.booking_time()}
          summary={time ? formatStart(time.startsAt, timezone) : null}
          onChange={() => flow.pickTime(null)}
        >
          <TimeStep
            organization={organization}
            service={service}
            scheduleId={scheduleId}
            timeZone={timezone}
            onPick={flow.pickTime}
          />
        </StepCard>
      ) : null}

      {flow.error ? (
        <BookingError
          error={flow.error}
          alternatives={flow.alternatives}
          timeZone={timezone}
          onPick={flow.pickTime}
        />
      ) : null}
      {time ? (
        <StepCard title={m.booking_details()}>
          <DetailsStep
            details={flow.details}
            onChange={flow.setDetails}
            onSubmit={flow.submit}
            busy={flow.isBooking}
          />
        </StepCard>
      ) : null}
    </div>
  );
}

interface PractitionerStepProps {
  practitioners: BookingPage["services"][number]["practitioners"];
  scheduleId: string | null | undefined;
  onPick: (scheduleId: string | null | undefined) => void;
}

function PractitionerStep({ practitioners, scheduleId, onPick }: Readonly<PractitionerStepProps>) {
  const chosen = practitioners.find((person) => person.scheduleId === scheduleId);
  return (
    <StepCard
      title={m.scheduling_practitioner()}
      summary={scheduleId === undefined ? null : (chosen?.name ?? m.scheduling_anyone())}
      onChange={() => onPick(undefined)}
    >
      <Button onClick={() => onPick(null)}>{m.scheduling_anyone()}</Button>
      {practitioners.map((person) => (
        <Button key={person.scheduleId} variant="outline" onClick={() => onPick(person.scheduleId)}>
          {person.name}
        </Button>
      ))}
    </StepCard>
  );
}
