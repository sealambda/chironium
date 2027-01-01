import { CalendarCheck } from "lucide-react";

import type { BookingService, Confirmation } from "@/booking/api/booking-api";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import { formatStart, formatZoned } from "@/shared/utils/zoned-format";

import { BookingTerms } from "./booking-terms";

interface ConfirmedProps {
  address: string | undefined;
  contact: string | undefined;
  confirmation: Confirmation;
  service: BookingService;
  email: string;
  timeZone: string;
  onRestart: () => void;
}

/** What was booked, and how to cancel it. */
export function Confirmed({
  confirmation,
  service,
  email,
  timeZone,
  onRestart,
  address,
  contact,
}: Readonly<ConfirmedProps>) {
  const canCancel =
    Date.parse(confirmation.startsAt) - service.cancellationNoticeMinutes * 60000 > Date.now();
  const emailText = [
    m.booking_confirmed_email({ email }),
    canCancel ? m.booking_cancel_link() : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 text-center" role="status">
        <CalendarCheck className="size-10 text-success" aria-hidden />
        <h1 className="text-xl font-semibold">{m.booking_confirmed_title()}</h1>
        <p className="font-medium" data-testid="booking-confirmed-time">
          {formatStart(confirmation.startsAt, timeZone)}–
          {formatZoned(confirmation.endsAt, "HH:mm", timeZone)}
        </p>
        <p className="text-muted-foreground">
          {[service.name, confirmation.practitionerName].filter(Boolean).join(" · ")}
        </p>
        <p className="text-sm text-muted-foreground">
          {m.booking_timezone({ timezone: timeZone })}
        </p>
        <BookingTerms
          service={service}
          timeZone={timeZone}
          startsAt={confirmation.startsAt}
          online={confirmation.online}
          address={address}
          contact={contact}
        />
        <p className="max-w-full min-w-0 break-words">
          {confirmation.emailSent ? emailText : m.booking_confirmed_no_email()}
        </p>
        {confirmation.online ? (
          <p>{confirmation.emailSent ? m.booking_online_email() : m.booking_online_no_email()}</p>
        ) : null}
        <Button variant="outline" onClick={onRestart}>
          {m.booking_again()}
        </Button>
      </CardContent>
    </Card>
  );
}
