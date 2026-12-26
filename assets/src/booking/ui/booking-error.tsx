import type { TimeOption } from "@/booking/api/booking-api";
import * as m from "@/paraglide/messages";
import { Card, CardContent } from "@/shared/ui/card";
import { schedulingErrorMessage } from "@/shared/utils/scheduling-errors";

import { TimeButton } from "./time-button";

interface BookingErrorProps {
  error: Error;
  alternatives: TimeOption[];
  timeZone: string;
  onPick: (time: TimeOption) => void;
}

/** Why the booking failed, with other times when one of them solves it. */
export function BookingError({
  error,
  alternatives,
  timeZone,
  onPick,
}: Readonly<BookingErrorProps>) {
  return (
    <Card role="alert" className="border-destructive/40">
      <CardContent className="flex flex-col gap-3">
        <p className="font-medium">{schedulingErrorMessage(error)}</p>
        {alternatives.length > 0 ? (
          <>
            <p className="text-sm text-muted-foreground">{m.booking_nearest()}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {alternatives.map((option) => (
                <TimeButton
                  key={option.sessionId ?? option.startsAt}
                  time={option}
                  timeZone={timeZone}
                  pattern="EEE d MMM, HH:mm"
                  onPick={onPick}
                />
              ))}
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
