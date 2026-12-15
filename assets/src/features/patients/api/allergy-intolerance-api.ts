import type { TerminologyTag } from "@/features/patients/types/terminology";
import { graphql } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";
import { toDateTimeEnd, toDateTimeStart } from "@/shared/utils/date-time-input";

// ─── Mutations ───────────────────────────────────────────────────────

const CreateAllergyIntoleranceMutation = graphql(`
  mutation CreateAllergyIntolerance($input: CreateAllergyIntoleranceInput!) {
    createAllergyIntolerance(input: $input) {
      result {
        id
        type
      }
      errors {
        message
      }
    }
  }
`);

const UpdateAllergyIntoleranceMutation = graphql(`
  mutation UpdateAllergyIntolerance(
    $id: ID!
    $input: UpdateAllergyIntoleranceInput
  ) {
    updateAllergyIntolerance(id: $id, input: $input) {
      result {
        id
        type
        clinicalStatus
        verificationStatus
        code {
          text
          coding {
            system
            code
            version
          }
        }
        onsetDateTime
        onsetAge {
          value
          code
        }
        onsetPeriod {
          start
          end
        }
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

// ─── Types ───────────────────────────────────────────────────────────

/** A single allergy or intolerance record returned by the patient query. */
export type { AllergyIntoleranceItem } from "./patients-api";

/** Form data for the allergies and intolerances onboarding fields. */
export interface AllergiesFormData {
  allergies: TerminologyTag[];
  intolerances: TerminologyTag[];
}

// ─── Functions ───────────────────────────────────────────────────────

/**
 * Create one record per tag for allergies and intolerances.
 */
export async function createAllergiesAndIntolerances(
  data: AllergiesFormData,
  patientId: string,
  organizationId: string,
): Promise<void> {
  const makeRecord = (type: "ALLERGY" | "INTOLERANCE", tag: TerminologyTag) =>
    (async () => {
      const result = await requestGraphql({
        document: CreateAllergyIntoleranceMutation,
        variables: {
          input: {
            type,
            clinicalStatus: "ACTIVE",
            verificationStatus: "CONFIRMED",
            code: tag.coding
              ? {
                  text: tag.label,
                  coding: [
                    {
                      system: tag.coding.system,
                      code: tag.coding.code,
                      version: tag.coding.version ?? undefined,
                    },
                  ],
                }
              : { text: tag.label },
            patientId,
          },
        },
        organizationId,
      });
      unwrapMutationResult(
        result.createAllergyIntolerance,
        `Failed to create ${type.toLowerCase()} record.`,
      );
    })();

  await Promise.all([
    ...data.allergies.map((tag) => makeRecord("ALLERGY", tag)),
    ...data.intolerances.map((tag) => makeRecord("INTOLERANCE", tag)),
  ]);
}

// ─── Full-record create/update for the detail dialog ─────────────────

export interface AllergyIntoleranceFormInput {
  type: "ALLERGY" | "INTOLERANCE";
  name: string;
  clinicalStatus: "ACTIVE" | "INACTIVE" | "RESOLVED";
  verificationStatus: "CONFIRMED" | "PRESUMED" | "UNCONFIRMED";
  onsetMode: "none" | "date" | "age" | "period";
  onsetDateTime?: string;
  onsetAge?: { value: string; unit: "A" | "MO" | "WK" | "D" };
  onsetPeriod?: { start?: string; end?: string };
}

/** Dates are read as calendar days in `timeZone`, the organization's. */
function buildAllergyInput(data: AllergyIntoleranceFormInput, timeZone: string | undefined) {
  // Always include all three onset fields so switching modes (especially to `none`)
  // clears the previously-set onset values instead of silently keeping them.
  let onsetDateTime: string | null = null;
  let onsetAge: { value: string; code: string; system: string } | null = null;
  let onsetPeriod: { start: string | null; end: string | null } | null = null;

  if (data.onsetMode === "date") {
    onsetDateTime = toDateTimeStart(data.onsetDateTime ?? "", timeZone) ?? null;
  } else if (data.onsetMode === "age" && data.onsetAge?.value) {
    onsetAge = {
      value: data.onsetAge.value,
      code: data.onsetAge.unit,
      system: "http://unitsofmeasure.org",
    };
  } else if (data.onsetMode === "period") {
    onsetPeriod = {
      start: toDateTimeStart(data.onsetPeriod?.start ?? "", timeZone) ?? null,
      end: toDateTimeEnd(data.onsetPeriod?.end ?? "", timeZone) ?? null,
    };
  }

  return {
    type: data.type,
    clinicalStatus: data.clinicalStatus,
    verificationStatus: data.verificationStatus,
    code: { text: data.name },
    onsetDateTime,
    onsetAge,
    onsetPeriod,
  };
}

/**
 * Create a single allergy or intolerance record with full clinical metadata.
 */
export async function createAllergyIntolerance(
  data: AllergyIntoleranceFormInput,
  patientId: string,
  organizationId: string,
  timeZone: string | undefined,
): Promise<void> {
  const result = await requestGraphql({
    document: CreateAllergyIntoleranceMutation,
    variables: { input: { ...buildAllergyInput(data, timeZone), patientId } },
    organizationId,
  });
  unwrapMutationResult(
    result.createAllergyIntolerance,
    "Failed to create allergy/intolerance record.",
  );
}

/**
 * Update all clinical fields on an existing allergy or intolerance record.
 */
export async function updateAllergyIntolerance(
  id: string,
  data: AllergyIntoleranceFormInput,
  organizationId: string,
  timeZone: string | undefined,
): Promise<void> {
  const result = await requestGraphql({
    document: UpdateAllergyIntoleranceMutation,
    variables: { id, input: buildAllergyInput(data, timeZone) },
    organizationId,
  });
  unwrapMutationResult(result.updateAllergyIntolerance, "Failed to update record.");
}

/**
 * Soft-removes a record by changing its verification status to indicate the
 * record was entered in error or has been clinically refuted.
 */
export async function removeAllergyIntolerance(
  id: string,
  reason: "ENTERED_IN_ERROR" | "REFUTED",
  organizationId: string,
): Promise<void> {
  const result = await requestGraphql({
    document: UpdateAllergyIntoleranceMutation,
    variables: { id, input: { verificationStatus: reason } },
    organizationId,
  });
  unwrapMutationResult(result.updateAllergyIntolerance, "Failed to remove record.");
}
