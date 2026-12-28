import { graphql, type ResultOf } from "@/graphql";
import { requestGraphql } from "@/shared/api/graphql";

const ListOrganizationsQuery = graphql(`
  query ListOrganizations($first: Int) {
    listOrganizations(first: $first) {
      results {
        id
        name
        slug
        timezone
        ownerId
        schedulingEnabled bookingAddress bookingEmail
        organizationUsers {
          userId
          role
        }
      }
    }
  }
`);

/** An organization record with its ID, name, and URL slug. */
export type OrganizationRecord = NonNullable<
  NonNullable<ResultOf<typeof ListOrganizationsQuery>["listOrganizations"]>["results"]
>[number];

/** Fetch all organizations the current user has access to. */
export async function fetchAccessibleOrganizations(): Promise<OrganizationRecord[]> {
  const data = await requestGraphql({
    document: ListOrganizationsQuery,
    variables: { first: 100 },
  });
  return data.listOrganizations?.results ?? [];
}
