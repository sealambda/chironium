import { graphql, type ResultOf, type VariablesOf } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";

const ClosuresQuery = graphql(`
  query Closures($from: DateTime!) {
    listClosures(from: $from, sort: [{ field: STARTS_AT, order: ASC }]) {
      id
      startsAt
      endsAt
      reason
      scheduleId
    }
  }
`);

const CreateClosureMutation = graphql(`
  mutation CreateClosure($input: CreateClosureInput!) {
    createClosure(input: $input) {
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

const DeleteClosureMutation = graphql(`
  mutation DeleteClosure($id: ID!) {
    deleteClosure(id: $id) {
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

export type Closure = ResultOf<typeof ClosuresQuery>["listClosures"][number];

export type ClosureInput = VariablesOf<typeof CreateClosureMutation>["input"];

export async function fetchClosures(organizationId: string): Promise<Closure[]> {
  const data = await requestGraphql({
    document: ClosuresQuery,
    variables: { from: new Date().toISOString() },
    organizationId,
  });
  return data.listClosures;
}

export async function createClosure(organizationId: string, input: ClosureInput) {
  const data = await requestGraphql({
    document: CreateClosureMutation,
    variables: { input },
    organizationId,
  });
  return unwrapMutationResult(data.createClosure, "Could not save the closure.");
}

export async function deleteClosure(organizationId: string, id: string) {
  const data = await requestGraphql({
    document: DeleteClosureMutation,
    variables: { id },
    organizationId,
  });
  return unwrapMutationResult(data.deleteClosure, "Could not delete the closure.");
}
