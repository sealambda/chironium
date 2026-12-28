import { graphql } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";

import type { WorkingHours } from "./setup-api";

const CreateScheduleMutation = graphql(`
  mutation CreateSchedule($input: CreateScheduleInput!) {
    createSchedule(input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const UpdateScheduleMutation = graphql(`
  mutation UpdateSchedule($id: ID!, $input: UpdateScheduleInput!) {
    updateSchedule(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const DeleteScheduleMutation = graphql(`
  mutation DeleteSchedule($id: ID!) {
    deleteSchedule(id: $id) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

const SetWorkingHoursMutation = graphql(`
  mutation SetWorkingHours($id: ID!, $input: SetWorkingHoursInput!) {
    setWorkingHours(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
        code
      }
    }
  }
`);

export async function createResource(
  organizationId: string,
  input: { kind: "ROOM" | "EQUIPMENT"; name: string },
) {
  const data = await requestGraphql({
    document: CreateScheduleMutation,
    variables: { input },
    organizationId,
  });
  return unwrapMutationResult(data.createSchedule, "Could not save the room or equipment.");
}

export async function renameResource(organizationId: string, id: string, name: string) {
  const data = await requestGraphql({
    document: UpdateScheduleMutation,
    variables: { id, input: { name } },
    organizationId,
  });
  return unwrapMutationResult(data.updateSchedule, "Could not save the room or equipment.");
}

export async function deleteResource(organizationId: string, id: string) {
  const data = await requestGraphql({
    document: DeleteScheduleMutation,
    variables: { id },
    organizationId,
  });
  return unwrapMutationResult(data.deleteSchedule, "Could not delete the room or equipment.");
}

export async function setWorkingHours(
  organizationId: string,
  id: string,
  workingHours: WorkingHours[],
) {
  const data = await requestGraphql({
    document: SetWorkingHoursMutation,
    variables: { id, input: { workingHours } },
    organizationId,
  });
  return unwrapMutationResult(data.setWorkingHours, "Could not save the weekly hours.");
}
