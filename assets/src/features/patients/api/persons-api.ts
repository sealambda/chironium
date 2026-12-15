import type { PatientListFilters } from "@/features/patients/model/person-filter-preferences";
import { graphql, type ResultOf } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";
import {
  type SubscriptionListItem,
  SubscriptionListItemFragment,
} from "@/shared/types/subscriptions";

import type { PersonFormData } from "./patients-api";

// ─── Queries ─────────────────────────────────────────────────────────

const ListPersonsQuery = graphql(
  `
  query ListPersons(
    $first: Int
    $after: String
    $sort: [PersonSortInput]
    $unassigned: Boolean
    $practitionerIds: [ID!]
    $hideFinishedPlans: Boolean
    $search: String
    $withCount: Boolean!
  ) {
    listPersons(
      first: $first
      after: $after
      sort: $sort
      unassigned: $unassigned
      practitionerIds: $practitionerIds
      hideFinishedPlans: $hideFinishedPlans
      search: $search
    ) {
      count @include(if: $withCount)
      endKeyset
      results {
        id
        name {
          given
          family
        }
        telecom {
          system
          value
        }
        birthDate
        gender
        latestSubscription {
          ...SubscriptionListItem
        }
      }
    }
  }
`,
  [SubscriptionListItemFragment],
);

const CountPersonsQuery = graphql(`
  query CountPersons($practitionerIds: [ID!]) {
    listPersons(first: 1, practitionerIds: $practitionerIds) {
      count
    }
  }
`);

export const personListSortOption = [
  "moreRecent",
  "lessRecent",
  "givenNameAsc",
  "givenNameDesc",
  "familyNameAsc",
  "familyNameDesc",
] as const;
export type PersonListSortOption = (typeof personListSortOption)[number];

const SORT_MORE_RECENT_FIRST = [{ field: "ID" as const, order: "DESC" as const }];
const SORT_LESS_RECENT_FIRST = [{ field: "ID" as const, order: "ASC" as const }];
const SORT_GIVEN_NAME_ASC = [{ field: "GIVEN_NAME_SORT_KEY" as const, order: "ASC" as const }];
const SORT_GIVEN_NAME_DESC = [{ field: "GIVEN_NAME_SORT_KEY" as const, order: "DESC" as const }];
const SORT_FAMILY_NAME_ASC = [{ field: "FAMILY_NAME_SORT_KEY" as const, order: "ASC" as const }];
const SORT_FAMILY_NAME_DESC = [{ field: "FAMILY_NAME_SORT_KEY" as const, order: "DESC" as const }];

function getPersonApiSort(sort: PersonListSortOption) {
  if (sort === "givenNameAsc") {
    return SORT_GIVEN_NAME_ASC;
  }
  if (sort === "givenNameDesc") {
    return SORT_GIVEN_NAME_DESC;
  }
  if (sort === "familyNameAsc") {
    return SORT_FAMILY_NAME_ASC;
  }
  if (sort === "familyNameDesc") {
    return SORT_FAMILY_NAME_DESC;
  }
  if (sort === "lessRecent") {
    return SORT_LESS_RECENT_FIRST;
  }
  return SORT_MORE_RECENT_FIRST;
}

// ─── Mutations ───────────────────────────────────────────────────────

const UpdatePersonMutation = graphql(`
  mutation UpdatePerson($id: ID!, $input: UpdatePersonInput!) {
    updatePerson(id: $id, input: $input) {
      result {
        id
        name {
          given
          family
        }
        telecom {
          system
          value
        }
        gender
        birthDate
      }
      errors {
        message
      }
    }
  }
`);

// ─── Types ───────────────────────────────────────────────────────────

type PersonListRow = NonNullable<
  NonNullable<ResultOf<typeof ListPersonsQuery>["listPersons"]>["results"]
>[number];

/** A person's demographics and contact details, shared by the list and detail views. */
export type Person = Omit<PersonListRow, "latestSubscription">;

/** A person with their most recent subscription, if any. */
export interface PatientListItem {
  person: Person;
  subscription?: SubscriptionListItem;
}

/** One page of the patients list. */
export interface PersonPage {
  items: PatientListItem[];
  /** Total matches across all pages; only the first page asks for it. */
  count: number | null;
  /** Cursor for the next page; null on the last page. */
  nextCursor: string | null;
}

// ─── Functions ───────────────────────────────────────────────────────

const PERSONS_PAGE_SIZE = 50;

/** Fetch one page of persons matching the list filters and search, starting after `cursor`. */
export async function fetchPersonPage(
  organizationId: string,
  {
    sort,
    filters,
    search,
    cursor,
  }: {
    sort: PersonListSortOption;
    filters: PatientListFilters;
    search: string;
    cursor: string | null;
  },
): Promise<PersonPage> {
  const { assignment } = filters;
  const result = await requestGraphql({
    document: ListPersonsQuery,
    variables: {
      first: PERSONS_PAGE_SIZE,
      after: cursor ?? undefined,
      sort: getPersonApiSort(sort),
      unassigned: assignment?.kind === "unassigned" || undefined,
      practitionerIds: assignment?.kind === "practitioner" ? [assignment.id] : undefined,
      hideFinishedPlans: filters.hideFinishedPlans || undefined,
      search: search || undefined,
      withCount: cursor === null,
    },
    organizationId,
  });

  const persons = result.listPersons?.results ?? [];
  const endKeyset = result.listPersons?.endKeyset ?? null;

  return {
    items: persons.map(({ latestSubscription, ...person }) => ({
      person,
      subscription: latestSubscription ?? undefined,
    })),
    count: result.listPersons?.count ?? null,
    // A short page is the last one, so skip the extra empty request.
    nextCursor: persons.length < PERSONS_PAGE_SIZE ? null : endKeyset,
  };
}

/** Count every person in the organization, or only those assigned to any of `practitionerIds`. */
export async function countPersons(
  organizationId: string,
  practitionerIds?: readonly string[],
): Promise<number> {
  const result = await requestGraphql({
    document: CountPersonsQuery,
    variables: { practitionerIds: practitionerIds ? [...practitionerIds] : undefined },
    organizationId,
  });
  return result.listPersons?.count ?? 0;
}

/** Update a person's demographics and contact info. */
export async function updatePerson(
  personId: string,
  data: PersonFormData,
  organizationId: string,
): Promise<void> {
  const fullName = `${data.givenName} ${data.familyName}`.trim();
  const telecom: Array<{ system: string; value: string }> = [];
  if (data.phone) {
    telecom.push({ system: "PHONE", value: data.phone });
  }
  if (data.email) {
    telecom.push({ system: "EMAIL", value: data.email });
  }
  if (data.instagram) {
    telecom.push({ system: "URL", value: data.instagram });
  }

  const result = await requestGraphql({
    document: UpdatePersonMutation,
    variables: {
      id: personId,
      input: {
        name: [{ given: [data.givenName], family: data.familyName, text: fullName }],
        birthDate: data.birthDate || undefined,
        gender: data.gender || undefined,
        telecom: telecom.length > 0 ? telecom : undefined,
      },
    },
    organizationId,
  });

  unwrapMutationResult(result.updatePerson, "Failed to update person.");
}
