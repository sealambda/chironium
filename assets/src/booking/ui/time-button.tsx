import type { TimeOption } from "@/booking/api/booking-api";
import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { formatZoned } from "@/shared/utils/zoned-format";

const placeName = (online: boolean) => (online ? m.scheduling_online() : m.scheduling_in_person());

interface TimeButtonProps {
  time: TimeOption;
  timeZone: string;
  pattern: string;
  onPick: (time: TimeOption) => void;
}

/** A time to pick. Sessions also show who leads them, where, and the places left; full ones can't be picked. */
export function TimeButton({ time, timeZone, pattern, onPick }: Readonly<TimeButtonProps>) {
  const details = [
    time.practitionerName,
    time.online === undefined ? null : placeName(time.online),
    time.placesLeft === undefined ? null : m.booking_places_left({ count: time.placesLeft }),
  ].filter(Boolean);
  return (
    <Button
      variant="outline"
      onClick={() => onPick(time)}
      disabled={time.placesLeft === 0}
      data-testid="booking-time"
    >
      {formatZoned(time.startsAt, pattern, timeZone)}
      {details.length > 0 ? (
        <span className="text-muted-foreground">{details.join(" · ")}</span>
      ) : null}
    </Button>
  );
}
