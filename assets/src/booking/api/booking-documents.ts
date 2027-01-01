import { graphql } from "@/graphql";

/**
 * The only documents the booking page runs, against `/book/gql`. They share the
 * portal's manifest; see `portal-documents.ts` for how IDs are made.
 */

const BookingPageQuery = graphql(`
  query BookingPage($organization: String!) {
    bookingPage(organization: $organization) {
      organizationName
      timezone
      services {
        id
        name
        durationMinutes
        horizonDays
        cancellationNoticeMinutes
        group
        online
        practitioners {
          scheduleId
          name
        }
      }
    }
  }
`);

export const BookingPageDocument = graphql.persisted<typeof BookingPageQuery>(
  // biome-ignore lint/security/noSecrets: A document hash, not a secret.
  "sha256:4f8d503304b9dbe397cedf79cf9b4c2e3022b376c8f4ec021f26d94d19688650",
);

const BookingFreeTimesQuery = graphql(`
  query BookingFreeTimes(
    $organization: String!
    $serviceId: ID!
    $scheduleId: ID
    $from: Date!
    $to: Date!
  ) {
    bookingFreeTimes(
      organization: $organization
      serviceId: $serviceId
      scheduleId: $scheduleId
      from: $from
      to: $to
    ) {
      startsAt
    }
  }
`);

export const BookingFreeTimesDocument = graphql.persisted<typeof BookingFreeTimesQuery>(
  // biome-ignore lint/security/noSecrets: A document hash, not a secret.
  "sha256:1517e9dad605f58a8a8d01bad06c17619e4968c40f1a8416e4eabce9e852be66",
);

const BookingSessionsQuery = graphql(`
  query BookingSessions($organization: String!, $serviceId: ID!, $scheduleId: ID) {
    bookingSessions(organization: $organization, serviceId: $serviceId, scheduleId: $scheduleId) {
      id
      startsAt
      placesLeft
      online
      practitionerName
    }
  }
`);

export const BookingSessionsDocument = graphql.persisted<typeof BookingSessionsQuery>(
  // biome-ignore lint/security/noSecrets: A document hash, not a secret.
  "sha256:9f4a896742f7173ec0a7f1aadb9237767a5e3819dba14ccc66bb0cdc8de37f84",
);

const BookOnlineMutation = graphql(`
  mutation BookOnline($input: BookOnlineInput!) {
    bookOnline(input: $input) {
      startsAt
      endsAt
      practitionerName
      online
      emailSent
    }
  }
`);

export const BookOnlineDocument = graphql.persisted<typeof BookOnlineMutation>(
  // biome-ignore lint/security/noSecrets: A document hash, not a secret.
  "sha256:3165195eb9b04b6c8d227aabb2989b3f28ca9d2d91d9d46396c1e7d981559582",
);
