import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addDays, parseISO } from "date-fns";
import { useState } from "react";

import {
  type BookingService,
  type BookOnlineInput,
  bookOnline,
  fetchTimes,
  type TimeOption,
} from "@/booking/api/booking-api";
import { nearestTimes } from "@/booking/model/times";
import type { ContactDetails } from "@/booking/ui/details-step";
import {
  isoToDateInput,
  laterDate,
  toDateInput,
  todayDateInput,
} from "@/shared/utils/date-time-input";
import { errorCode } from "@/shared/utils/scheduling-errors";

const NEAREST_COUNT = 6;
const NEAREST_DAYS = 14;
/** Errors that another time solves. */
const TIME_ERRORS = new Set([
  "taken",
  "session_full",
  "not_offered",
  "not_open",
  "closed",
  "outside_hours",
]);
const NO_DETAILS: ContactDetails = { givenName: "", familyName: "", email: "", phone: "" };

/** `undefined` until chosen; `null` is anyone available. */
type PractitionerChoice = string | null | undefined;

/** What a client has chosen so far, and the booking itself. */
export function useBookingFlow(organization: string, timeZone: string) {
  const queryClient = useQueryClient();
  const [service, setService] = useState<BookingService | null>(null);
  const [scheduleId, setScheduleId] = useState<PractitionerChoice>(undefined);
  const [time, setTime] = useState<TimeOption | null>(null);
  const [lastTime, setLastTime] = useState<string | null>(null);
  const [details, setDetails] = useState(NO_DETAILS);
  const [alternatives, setAlternatives] = useState<TimeOption[]>([]);
  // A retry sends the same ID, so the server books only once. A new choice needs a new one.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  const { mutate, reset, data, error, isPending } = useMutation({
    mutationFn: bookOnline,
    onError: async (cause) => {
      if (service && time && TIME_ERRORS.has(errorCode(cause) ?? "")) {
        const wanted = time.startsAt;
        setAlternatives(
          await findAlternatives({ organization, service, scheduleId, wanted, timeZone }),
        );
      }
      await queryClient.invalidateQueries({ queryKey: ["times", organization] });
    },
  });

  const pickTime = (next: TimeOption | null) => {
    if (next) {
      setLastTime(next.startsAt);
    }
    setTime(next);
    setAlternatives([]);
    setRequestId(crypto.randomUUID());
    reset();
  };
  const pickPractitioner = (next: PractitionerChoice) => {
    setLastTime(null);
    setScheduleId(next);
    pickTime(null);
  };
  const pickService = (next: BookingService | null) => {
    setService(next);
    // With one practitioner there is nothing to choose.
    pickPractitioner(next && next.practitioners.length <= 1 ? null : undefined);
  };
  const needsNewTime = Boolean(error && TIME_ERRORS.has(errorCode(error) ?? ""));
  const submit = () => {
    if (service && time && !needsNewTime && !isPending) {
      mutate({
        organization,
        requestId,
        ...placeOf(service, time, scheduleId),
        ...trimmed(details),
      });
    }
  };

  return {
    service,
    lastTime,
    scheduleId,
    time,
    details,
    alternatives,
    confirmation: data,
    error,
    isBooking: isPending,
    needsNewTime,
    restart: () => {
      setDetails(NO_DETAILS);
      pickService(null);
    },
    pickService,
    pickPractitioner,
    pickTime,
    setDetails,
    submit,
  };
}

/** The free times closest to one that can't be booked anymore. */
async function findAlternatives(params: {
  organization: string;
  service: BookingService;
  scheduleId: PractitionerChoice;
  wanted: string;
  timeZone: string;
}): Promise<TimeOption[]> {
  const { organization, service, scheduleId = null, wanted, timeZone } = params;
  const day = parseISO(isoToDateInput(wanted, timeZone));
  const times = await fetchTimes({
    organization,
    service,
    scheduleId,
    from: laterDate(toDateInput(addDays(day, -NEAREST_DAYS)), todayDateInput(timeZone)),
    to: toDateInput(addDays(day, NEAREST_DAYS)),
  }).catch(() => []);
  return nearestTimes(times, wanted, NEAREST_COUNT);
}

/** A place in a session, or a free time with one practitioner or anyone. */
function placeOf(service: BookingService, time: TimeOption, scheduleId: PractitionerChoice) {
  return time.sessionId
    ? { sessionId: time.sessionId }
    : { serviceId: service.id, startsAt: time.startsAt, scheduleId };
}

function trimmed(
  details: ContactDetails,
): Pick<BookOnlineInput, "givenName" | "familyName" | "email" | "phone"> {
  return {
    givenName: details.givenName.trim(),
    familyName: details.familyName.trim(),
    email: details.email.trim(),
    phone: details.phone.trim() || null,
  };
}
