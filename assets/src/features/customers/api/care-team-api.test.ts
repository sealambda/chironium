import { afterEach, describe, expect, it, vi } from "vitest";

import { bulkReassignPractitionersToCustomers } from "@/features/customers/api/care-team-api";

const requestGraphqlMock = vi.hoisted(() => vi.fn());

vi.mock("@/shared/api/graphql", () => ({
  requestGraphql: requestGraphqlMock,
}));

describe("care team bulk reassignment", () => {
  afterEach(() => {
    requestGraphqlMock.mockReset();
  });

  it("keeps the first practitioner when adding a second without replace (mirrors two sequential UI operations)", async () => {
    requestGraphqlMock
      .mockResolvedValueOnce({
        listPatients: { results: [{ id: "patient-1", personId: "person-1" }] },
      })
      .mockResolvedValueOnce({ listCareTeams: { results: [] } })
      .mockResolvedValueOnce({
        createCareTeam: { result: { id: "team-1" }, errors: null },
      })
      .mockResolvedValueOnce({
        createCareTeamParticipant: { result: { id: "part-a" }, errors: null },
      });

    await bulkReassignPractitionersToCustomers({
      organizationId: "org-1",
      personIds: ["person-1"],
      practitionerIds: ["prac-a"],
      replaceExistingAssignments: false,
    });

    requestGraphqlMock
      .mockResolvedValueOnce({
        listPatients: { results: [{ id: "patient-1", personId: "person-1" }] },
      })
      .mockResolvedValueOnce({
        listCareTeams: {
          results: [
            {
              id: "team-1",
              status: "ACTIVE",
              subjectPatientId: "patient-1",
              participants: [{ id: "part-a", practitionerId: "prac-a" }],
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        createCareTeamParticipant: { result: { id: "part-b" }, errors: null },
      });

    await bulkReassignPractitionersToCustomers({
      organizationId: "org-1",
      personIds: ["person-1"],
      practitionerIds: ["prac-b"],
      replaceExistingAssignments: false,
    });

    const secondBatch = requestGraphqlMock.mock.calls.slice(4);
    expect(secondBatch).toHaveLength(3);

    const isDeleteShape = (vars: Record<string, unknown> | undefined) =>
      Boolean(vars && Object.keys(vars).length === 1 && "id" in vars);

    for (const call of secondBatch) {
      const vars = (call[0] as { variables?: Record<string, unknown> }).variables;
      expect(isDeleteShape(vars)).toBe(false);
    }
  });

  it("drops prior practitioners and keeps only the selected one when replace is enabled", async () => {
    requestGraphqlMock
      .mockResolvedValueOnce({
        listPatients: { results: [{ id: "patient-1", personId: "person-1" }] },
      })
      .mockResolvedValueOnce({
        listCareTeams: {
          results: [
            {
              id: "team-1",
              status: "ACTIVE",
              subjectPatientId: "patient-1",
              participants: [
                { id: "part-a", practitionerId: "prac-a" },
                { id: "part-b", practitionerId: "prac-b" },
              ],
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        deleteCareTeamParticipant: { result: { id: "part-a" }, errors: null },
      })
      .mockResolvedValueOnce({
        deleteCareTeamParticipant: { result: { id: "part-b" }, errors: null },
      })
      .mockResolvedValueOnce({
        createCareTeamParticipant: { result: { id: "part-new" }, errors: null },
      });

    await bulkReassignPractitionersToCustomers({
      organizationId: "org-1",
      personIds: ["person-1"],
      practitionerIds: ["prac-b"],
      replaceExistingAssignments: true,
    });

    const creates = requestGraphqlMock.mock.calls.filter((call) => {
      const vars = (call[0] as { variables?: { input?: { practitionerId?: string } } }).variables;
      return vars?.input?.practitionerId === "prac-b";
    });
    expect(creates).toHaveLength(1);
  });

  it("looks people up in batches so no lookup hits the 250-row limit", async () => {
    type Vars = { filter?: { personId?: { in: string[] }; subjectPatientId?: { in: string[] } } };
    requestGraphqlMock.mockImplementation(({ variables }: { variables: Vars }) => {
      const personIds = variables.filter?.personId?.in;
      if (personIds) {
        return Promise.resolve({
          listPatients: { results: personIds.map((id) => ({ id: `patient-${id}`, personId: id })) },
        });
      }
      const patientIds = variables.filter?.subjectPatientId?.in ?? [];
      return Promise.resolve({
        listCareTeams: {
          results: patientIds.map((id) => ({
            id: `team-${id}`,
            status: "ACTIVE",
            subjectPatientId: id,
            participants: [{ id: `part-${id}`, practitionerId: "prac-b" }],
          })),
        },
      });
    });

    const personIds = Array.from({ length: 120 }, (_, i) => `person-${i}`);
    const result = await bulkReassignPractitionersToCustomers({
      organizationId: "org-1",
      personIds,
      practitionerIds: ["prac-b"],
      replaceExistingAssignments: false,
    });

    const batchSizes = requestGraphqlMock.mock.calls
      .map((call) => (call[0] as { variables: Vars }).variables.filter?.personId?.in.length)
      .filter((size) => size !== undefined);
    expect(batchSizes).toEqual([50, 50, 20]);
    expect(result.personsSkippedWithoutPatient).toEqual([]);
  });
});
