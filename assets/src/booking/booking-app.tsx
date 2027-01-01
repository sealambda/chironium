import { useQuery } from "@tanstack/react-query";
import { addMinutes } from "date-fns";
import { CalendarX } from "lucide-react";

import {
  type BookingPage,
  type BookingService,
  fetchBookingPage,
  type TimeOption,
} from "@/booking/api/booking-api";
import { useBookingFlow } from "@/booking/hooks/use-booking-flow";
import { BookingError } from "@/booking/ui/booking-error";
import { BookingTerms } from "@/booking/ui/booking-terms";
import { Confirmed } from "@/booking/ui/confirmed";
import { DetailsStep } from "@/booking/ui/details-step";
import { StepCard } from "@/booking/ui/step-card";
import { TimeStep } from "@/booking/ui/time-step";
import * as m from "@/paraglide/messages";
import { PortalMessage } from "@/portal/ui/portal-message";
import { PortalShell } from "@/portal/ui/portal-shell";
import { Button } from "@/shared/ui/button";
import { Loading } from "@/shared/ui/loading";
import { formatStart, formatZoned } from "@/shared/utils/zoned-format";

/** Service → practitioner → time → contact details → confirmed. */
export interface BookingProps {
  organization: string;
  address?: string | undefined;
  contact?: string | undefined;
}
export function BookingApp({ organization, address, contact }: Readonly<BookingProps>) {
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
      <BookingFlow organization={organization} page={page} address={address} contact={contact} />
    </PortalShell>
  );
}

function serviceSummary(service: BookingService | null, time: TimeOption | null) {
  if (!service) {
    return null;
  }
  return [
    service.name,
    m.scheduling_minutes({ count: service.durationMinutes }),
    (time?.online ?? service.online) ? m.scheduling_online() : m.scheduling_in_person(),
    time?.practitionerName ??
      (service.practitioners.length === 1 ? service.practitioners[0]?.name : null),
  ]
    .filter(Boolean)
    .join(" · ");
}
function BookingFlow({
  organization,
  page: { services, timezone, organizationName },
  address,
  contact,
}: Readonly<BookingProps & { page: BookingPage }>) {
  const flow = useBookingFlow(organization, timezone);
  const { service, scheduleId, time } = flow;

  if (flow.confirmation && service) {
    return (
      <Confirmed
        contact={contact}
        address={address}
        confirmation={flow.confirmation}
        service={service}
        email={flow.details.email.trim()}
        timeZone={timezone}
        onRestart={flow.restart}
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
          summary={serviceSummary(service, time)}
          onChange={() => flow.pickService(null)}
        >
          {services.map((option) => (
            <Button
              key={option.id}
              variant="outline"
              className="h-auto flex-col items-start gap-1 py-3 text-start whitespace-normal sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              onClick={() => flow.pickService(option)}
            >
              <span className="min-w-0 wrap-anywhere">{option.name}</span>
              <span className="font-normal text-muted-foreground sm:text-end">
                {[
                  m.scheduling_minutes({ count: option.durationMinutes }),
                  option.online ? m.scheduling_online() : m.scheduling_in_person(),
                  option.group ? m.booking_class() : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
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
          summary={
            time
              ? `${formatStart(time.startsAt, timezone)}–${formatZoned(addMinutes(time.startsAt, service.durationMinutes).toISOString(), "HH:mm", timezone)} · ${timezone}`
              : null
          }
          onChange={() => flow.pickTime(null)}
        >
          <TimeStep
            previous={flow.lastTime}
            organization={organization}
            service={service}
            scheduleId={scheduleId}
            timeZone={timezone}
            onPick={flow.pickTime}
          />
        </StepCard>
      ) : null}

      {time && service ? (
        <BookingTerms
          preview
          service={service}
          timeZone={timezone}
          startsAt={time.startsAt}
          online={time.online ?? service.online}
          address={address || organizationName}
          contact={contact}
        />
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
            needsNewTime={flow.needsNewTime}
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
      <Button
        className="h-auto min-h-9 justify-start text-start whitespace-normal"
        variant="outline"
        onClick={() => onPick(null)}
      >
        {m.scheduling_anyone()}
      </Button>
      {practitioners.map((person) => (
        <Button
          key={person.scheduleId}
          className="h-auto min-h-9 justify-start text-start wrap-anywhere whitespace-normal"
          variant="outline"
          onClick={() => onPick(person.scheduleId)}
        >
          {person.name}
        </Button>
      ))}
    </StepCard>
  );
}
