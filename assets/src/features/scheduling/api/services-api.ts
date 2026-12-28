import { graphql, type VariablesOf } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";

const CreateServiceMutation = graphql(`
  mutation CreateService($input: CreateServiceInput!) {
    createService(input: $input) {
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

const UpdateServiceMutation = graphql(`
  mutation UpdateService($id: ID!, $input: UpdateServiceInput!) {
    updateService(id: $id, input: $input) {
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

const DeleteServiceMutation = graphql(`
  mutation DeleteService($id: ID!) {
    deleteService(id: $id) {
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

export type ServiceInput = VariablesOf<typeof CreateServiceMutation>["input"];

/** Creates a service, or updates it when `id` is given. */
export async function saveService(organizationId: string, id: string | null, input: ServiceInput) {
  if (id) {
    const updated = await requestGraphql({
      document: UpdateServiceMutation,
      variables: { id, input },
      organizationId,
    });
    return unwrapMutationResult(updated.updateService, "Could not save the service.");
  }
  const created = await requestGraphql({
    document: CreateServiceMutation,
    variables: { input },
    organizationId,
  });
  return unwrapMutationResult(created.createService, "Could not save the service.");
}

export async function deleteService(organizationId: string, id: string) {
  const data = await requestGraphql({
    document: DeleteServiceMutation,
    variables: { id },
    organizationId,
  });
  return unwrapMutationResult(data.deleteService, "Could not delete the service.");
}
