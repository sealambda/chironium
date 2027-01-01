import type { TimeOption } from "@/booking/api/booking-api";
import * as m from "@/paraglide/messages";
import { Badge } from "@/shared/ui/badge";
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
  const full = time.placesLeft === 0;
  const details = [
    time.practitionerName,
    time.online === undefined ? null : placeName(time.online),
    full || time.placesLeft === undefined
      ? null
      : m.booking_places_left({ count: time.placesLeft }),
  ].filter(Boolean);
  return (
    <Button
      variant="outline"
      className="h-auto min-h-10 flex-wrap whitespace-normal disabled:border-dashed disabled:bg-muted disabled:opacity-100"
      onClick={() => onPick(time)}
      disabled={full}
      data-testid="booking-time"
    >
      {formatZoned(time.startsAt, pattern, timeZone)}
      {details.length > 0 ? (
        <span className="text-muted-foreground">{details.join(" · ")}</span>
      ) : null}
      {full ? <Badge variant="warning">{m.scheduling_full()}</Badge> : null}
    </Button>
  );
}
