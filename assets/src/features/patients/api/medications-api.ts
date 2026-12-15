import type { TerminologyTag } from "@/features/patients/types/terminology";
import { codeInputFromTerminologyTag } from "@/features/patients/utils/terminology-code-mutation";
import { graphql, type VariablesOf } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";
import { toDateTimeEnd, toDateTimeStart } from "@/shared/utils/date-time-input";

// ─── Mutations ───────────────────────────────────────────────────────

const CreateMedicationStatementMutation = graphql(`
  mutation CreateMedicationStatement($input: CreateMedicationStatementInput!) {
    createMedicationStatement(input: $input) {
      result {
        id
      }
      errors {
        message
      }
    }
  }
`);

const UpdateMedicationStatementMutation = graphql(`
  mutation UpdateMedicationStatement($id: ID!, $input: UpdateMedicationStatementInput) {
    updateMedicationStatement(id: $id, input: $input) {
      result {
        id
        note {
          text
          time
          authorReference
          authorString
        }
      }
      errors {
        message
      }
    }
  }
`);

const DeleteMedicationStatementMutation = graphql(`
  mutation DeleteMedicationStatement($id: ID!) {
    deleteMedicationStatement(id: $id) {
      result {
        id
      }
      errors {
        message
      }
    }
  }
`);

// ─── Types ───────────────────────────────────────────────────────────

/** One row in the patient's medications list (FHIR MedicationStatement). */
export type { MedicationItem } from "./patients-api";

type CreateMedicationStatementInput = NonNullable<
  VariablesOf<typeof CreateMedicationStatementMutation>["input"]
>;

export type MedicationCreateOptions = Partial<
  Pick<
    CreateMedicationStatementInput,
    "status" | "effectiveDateTime" | "effectivePeriod" | "dateAsserted"
  >
>;

/** Form data for the medications onboarding step. */
export interface MedicationsFormData {
  medications: TerminologyTag[];
}

// ─── Functions ───────────────────────────────────────────────────────

/**
 * Create one MedicationStatement per tag.
 */
export async function createMedicationsFromTags(
  tags: TerminologyTag[],
  patientId: string,
  organizationId: string,
  options: MedicationCreateOptions = {},
): Promise<void> {
  const makeRecord = (tag: TerminologyTag) =>
    (async () => {
      const result = await requestGraphql({
        document: CreateMedicationStatementMutation,
        variables: {
          input: {
            status: options.status ?? "RECORDED",
            effectiveDateTime: options.effectiveDateTime,
            effectivePeriod: options.effectivePeriod,
            dateAsserted: options.dateAsserted,
            subjectId: patientId,
            medication: codeInputFromTerminologyTag(tag),
          },
        },
        organizationId,
      });
      unwrapMutationResult(result.createMedicationStatement, "Failed to create medication record.");
    })();

  await Promise.all(tags.map((tag) => makeRecord(tag)));
}

/**
 * Permanently removes a medication statement.
 */
export async function deleteMedicationStatement(id: string, organizationId: string): Promise<void> {
  const result = await requestGraphql({
    document: DeleteMedicationStatementMutation,
    variables: { id },
    organizationId,
  });
  unwrapMutationResult(result.deleteMedicationStatement, "Failed to delete medication.");
}

// ─── Detail update ────────────────────────────────────────────────────

/**
 * Form values for the medication detail dialog. Date fields are ISO date
 * strings (`YYYY-MM-DD`); empty strings indicate the field was cleared.
 */
export interface MedicationFormInput {
  name: string;
  course: "current" | "past";
  startDate: string;
  endDate: string;
}

/** Update name, course, effective period, and assertion date on a medication. */
export async function updateMedication(
  id: string,
  data: MedicationFormInput,
  organizationId: string,
  timeZone: string | undefined,
): Promise<void> {
  const start = toDateTimeStart(data.startDate, timeZone) ?? null;
  const end = data.course === "past" ? (toDateTimeEnd(data.endDate, timeZone) ?? null) : null;
  const hasPeriod = start !== null || end !== null;

  const result = await requestGraphql({
    document: UpdateMedicationStatementMutation,
    variables: {
      id,
      input: {
        medication: { text: data.name },
        // Send explicit nulls so cleared dates and switching effectiveDateTime <-> effectivePeriod
        // overwrite previous values instead of leaving them in place.
        effectivePeriod: hasPeriod ? { start, end } : null,
        effectiveDateTime: null,
      },
    },
    organizationId,
  });
  unwrapMutationResult(result.updateMedicationStatement, "Failed to update medication.");
}
