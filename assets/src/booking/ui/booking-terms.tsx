import { subMinutes } from "date-fns";

import type { BookingService } from "@/booking/api/booking-api";
import * as m from "@/paraglide/messages";
import { formatStart } from "@/shared/utils/zoned-format";

interface TermsProps {
  preview?: boolean;
  service: BookingService;
  timeZone: string;
  startsAt: string;
  online: boolean;
  address: string | undefined;
  contact: string | undefined;
}
export function BookingTerms({
  preview,
  service,
  timeZone,
  startsAt,
  online,
  address,
  contact,
}: Readonly<TermsProps>) {
  const deadline = subMinutes(startsAt, service.cancellationNoticeMinutes);
  return (
    <div className="flex flex-col gap-1 text-sm">
      {preview && online ? <p>{m.booking_video_instructions()}</p> : null}
      {!online && address ? (
        <p className="font-medium break-words">{m.booking_at({ name: address })}</p>
      ) : null}
      <p className="text-muted-foreground">
        {deadline.getTime() <= Date.now()
          ? m.booking_expired()
          : m.booking_deadline({
              time: `${formatStart(deadline.toISOString(), timeZone)} (${timeZone})`,
            })}
      </p>
      {contact ? (
        <a className="break-all text-primary underline" href={`mailto:${contact}`}>
          {contact}
        </a>
      ) : null}
    </div>
  );
}
