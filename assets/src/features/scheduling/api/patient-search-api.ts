import { maskedContact } from "@/features/scheduling/model/masked-contact";
import { graphql } from "@/graphql";
import { requestGraphql } from "@/shared/api/graphql";
import { formatPersonName } from "@/shared/utils/person-utils";

const SearchPersonsQuery = graphql(`
  query SearchPersonsToBook($search: String) {
    listPersons(
      first: 20
      search: $search
      patientsOnly: true
      sort: [{ field: GIVEN_NAME_SORT_KEY, order: ASC }]
    ) {
      results {
        id
        birthDate
        telecom {
          system
          value
        }
        name {
          given
          family
          text
        }
      }
    }
  }
`);

const PatientsOfPersonsQuery = graphql(`
  query PatientsOfPersons($personIds: [ID!]!) {
    listPatients(first: 20, filter: { personId: { in: $personIds } }) {
      results {
        id
        personId
      }
    }
  }
`);

/** A patient who can be booked. */
export interface PatientOption {
  contact?: string;
  reference?: string;
  birthDate?: string | null;
  id: string;
  name: string;
}

/** The first 20 patients whose name matches. */
export async function searchPatients(
  organizationId: string,
  search: string,
): Promise<PatientOption[]> {
  const persons = await requestGraphql({
    document: SearchPersonsQuery,
    variables: { search: search || null },
    organizationId,
  });
  const people = persons.listPersons?.results ?? [];
  if (people.length === 0) {
    return [];
  }

  const patients = await requestGraphql({
    document: PatientsOfPersonsQuery,
    variables: { personIds: people.map((person) => person.id) },
    organizationId,
  });
  const patientIds = new Map(
    patients.listPatients?.results?.map((patient) => [patient.personId, patient.id]),
  );
  return people.flatMap((person) => {
    const id = patientIds.get(person.id);
    if (!id) {
      return [];
    }
    const contact = maskedContact(person.telecom);
    return [{ id, birthDate: person.birthDate, contact, name: formatPersonName(person.name) }];
  });
}
