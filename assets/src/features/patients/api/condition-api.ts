import type { TerminologyTag } from "@/features/patients/types/terminology";
import { codeInputFromTerminologyTag } from "@/features/patients/utils/terminology-code-mutation";
import { graphql, type VariablesOf } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";
import { toDateTimeStart } from "@/shared/utils/date-time-input";

// ─── Mutations ───────────────────────────────────────────────────────

const CreateConditionMutation = graphql(`
  mutation CreateCondition($input: CreateConditionInput!) {
    createCondition(input: $input) {
      result {
        id
      }
      errors {
        message
      }
    }
  }
`);

const UpdateConditionMutation = graphql(`
  mutation UpdateCondition($id: ID!, $input: UpdateConditionInput) {
    updateCondition(id: $id, input: $input) {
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

// ─── Types ───────────────────────────────────────────────────────────

/** One condition row returned by the patient query. */
export type { ConditionItem } from "./patients-api";

type CreateConditionInput = NonNullable<VariablesOf<typeof CreateConditionMutation>["input"]>;

export type ConditionClinicalStatus = NonNullable<CreateConditionInput["clinicalStatus"]>;

export type ConditionCreateOptions = Partial<
  Pick<
    CreateConditionInput,
    | "clinicalStatus"
    | "verificationStatus"
    | "onsetDateTime"
    | "onsetPeriod"
    | "abatementDateTime"
    | "abatementPeriod"
  >
>;

/** Form data for the pathologies (conditions) onboarding step. */
export interface PathologiesFormData {
  pathologies: TerminologyTag[];
}

// ─── Functions ───────────────────────────────────────────────────────

/**
 * Create one Condition per tag.
 */
export async function createConditionsFromTags(
  tags: TerminologyTag[],
  patientId: string,
  organizationId: string,
  options: ConditionCreateOptions = {},
): Promise<void> {
  const makeRecord = (tag: TerminologyTag) =>
    (async () => {
      const result = await requestGraphql({
        document: CreateConditionMutation,
        variables: {
          input: {
            clinicalStatus: options.clinicalStatus ?? "ACTIVE",
            verificationStatus: options.verificationStatus ?? "CONFIRMED",
            onsetDateTime: options.onsetDateTime,
            onsetPeriod: options.onsetPeriod,
            abatementDateTime: options.abatementDateTime,
            abatementPeriod: options.abatementPeriod,
            subjectId: patientId,
            code: codeInputFromTerminologyTag(tag),
          },
        },
        organizationId,
      });
      unwrapMutationResult(result.createCondition, "Failed to create condition record.");
    })();

  await Promise.all(tags.map((tag) => makeRecord(tag)));
}

// ─── Detail update / soft removal ─────────────────────────────────────

type ConditionVerificationStatus = NonNullable<CreateConditionInput["verificationStatus"]>;

/**
 * Form values for the condition detail dialog. Date fields are ISO date
 * strings (`YYYY-MM-DD`); empty strings indicate the field was cleared.
 */
export interface ConditionFormInput {
  name: string;
  clinicalStatus: ConditionClinicalStatus;
  verificationStatus: ConditionVerificationStatus;
  onsetDate: string;
  abatementDate: string;
}

const ABATED_STATUSES: ReadonlySet<ConditionClinicalStatus> = new Set([
  "INACTIVE",
  "REMISSION",
  "RESOLVED",
]);

/** Dates are read as calendar days in `timeZone`, the organization's. */
function buildConditionInput(data: ConditionFormInput, timeZone: string | undefined) {
  const abated = ABATED_STATUSES.has(data.clinicalStatus);
  return {
    clinicalStatus: data.clinicalStatus,
    verificationStatus: data.verificationStatus,
    code: { text: data.name },
    // Send explicit null for cleared dates (and for abatement when status flips back to active),
    // since graphql-request omits `undefined` and would otherwise leave previous values intact.
    onsetDateTime: toDateTimeStart(data.onsetDate, timeZone) ?? null,
    abatementDateTime: abated ? (toDateTimeStart(data.abatementDate, timeZone) ?? null) : null,
  };
}

/** Update all clinical fields on an existing condition record. */
export async function updateCondition(
  id: string,
  data: ConditionFormInput,
  organizationId: string,
  timeZone: string | undefined,
): Promise<void> {
  const result = await requestGraphql({
    document: UpdateConditionMutation,
    variables: { id, input: buildConditionInput(data, timeZone) },
    organizationId,
  });
  unwrapMutationResult(result.updateCondition, "Failed to update condition.");
}

/**
 * Soft-removes a condition by changing its verification status to indicate the
 * record was entered in error or has been clinically refuted.
 */
export async function removeCondition(
  id: string,
  reason: "ENTERED_IN_ERROR" | "REFUTED",
  organizationId: string,
): Promise<void> {
  const result = await requestGraphql({
    document: UpdateConditionMutation,
    variables: { id, input: { verificationStatus: reason } },
    organizationId,
  });
  unwrapMutationResult(result.updateCondition, "Failed to remove condition.");
}
