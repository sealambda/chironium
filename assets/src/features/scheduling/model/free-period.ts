import * as m from "@/paraglide/messages";

import { type Block, DAY_MINUTES } from "./calendar";
import { toClock } from "./calendar-clock";

/** When free time starts and ends. Midnight is left out, because nobody opens or closes then. */
export function freePeriod({ start, end }: Block, label = toClock): string {
  if (start === 0) {
    return end === DAY_MINUTES
      ? m.scheduling_closure_all_day()
      : m.scheduling_free_until({ time: label(end) });
  }
  return end === DAY_MINUTES
    ? m.scheduling_free_from({ time: label(start) })
    : `${label(start)}–${label(end)}`;
}
