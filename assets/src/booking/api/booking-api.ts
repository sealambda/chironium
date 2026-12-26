import type { ResultOf, VariablesOf } from "@/graphql";
import { requestPersisted } from "@/shared/api/persisted";

import {
  BookingFreeTimesDocument,
  BookingPageDocument,
  BookingSessionsDocument,
  BookOnlineDocument,
} from "./booking-documents";

const ENDPOINT = "/book/gql";

export type BookingPage = ResultOf<typeof BookingPageDocument>["bookingPage"];
export type BookingService = NonNullable<BookingPage["services"][number]>;
export type Confirmation = ResultOf<typeof BookOnlineDocument>["bookOnline"];
export type BookOnlineInput = VariablesOf<typeof BookOnlineDocument>["input"];

/** A free time, or a place in a group session. */
export interface TimeOption {
  startsAt: string;
  sessionId?: string;
  placesLeft?: number;
  /** A session keeps what its service was when staff scheduled it. */
  online?: boolean;
  practitionerName?: string | null;
}

export async function fetchBookingPage(organization: string): Promise<BookingPage> {
  const data = await requestPersisted(ENDPOINT, BookingPageDocument, { organization });
  return data.bookingPage;
}

/** Times between two dates. A group service offers its sessions instead. */
export async function fetchTimes(params: {
  organization: string;
  service: BookingService;
  scheduleId: string | null;
  from: string;
  to: string;
}): Promise<TimeOption[]> {
  const { organization, service, scheduleId, from, to } = params;
  const target = { organization, serviceId: service.id, scheduleId };
  if (service.group) {
    const data = await requestPersisted(ENDPOINT, BookingSessionsDocument, target);
    return data.bookingSessions.map(({ id, ...session }) => ({ ...session, sessionId: id }));
  }
  const data = await requestPersisted(ENDPOINT, BookingFreeTimesDocument, { ...target, from, to });
  return data.bookingFreeTimes;
}

export async function bookOnline(input: BookOnlineInput): Promise<Confirmation> {
  const data = await requestPersisted(ENDPOINT, BookOnlineDocument, { input });
  return data.bookOnline;
}
