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
      practitionerName
    }
  }
`);

export const BookingSessionsDocument = graphql.persisted<typeof BookingSessionsQuery>(
  // biome-ignore lint/security/noSecrets: A document hash, not a secret.
  "sha256:79d6fb29403ba46db8878965be38f32440408293393bfeeb6897136888c045a2",
);

const BookOnlineMutation = graphql(`
  mutation BookOnline($input: BookOnlineInput!) {
    bookOnline(input: $input) {
      startsAt
      endsAt
      practitionerName
      emailSent
    }
  }
`);

export const BookOnlineDocument = graphql.persisted<typeof BookOnlineMutation>(
  // biome-ignore lint/security/noSecrets: A document hash, not a secret.
  "sha256:9c6a91927d54f65691c19413f87cef970c0e68df0340cc67a35c9a51cc9c6dae",
);
