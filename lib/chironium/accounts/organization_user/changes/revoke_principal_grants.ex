defmodule Chironium.Accounts.OrganizationUser.Changes.RevokePrincipalGrants do
  @moduledoc """
  Deletes every principal grant the departing member holds in the organization,
  in the same transaction as the membership.

  A principal nobody else holds a grant on is released first, through its
  domain's `PrincipalResolver`, so that domain can wind it down: a practitioner
  is retired and their patients are handed to the practitioner named by
  `reassign_to_practitioner_id`.

  Grants are deleted, not deactivated: accepting an invitation keeps any grant
  the invitee already has, so a deactivated one would survive a re-invitation.
  """

  use Ash.Resource.Change

  require Ash.Query

  alias Chironium.Accounts.ActorResolver
  alias Chironium.Accounts.Authorization
  alias Chironium.Accounts.PrincipalGrant

  @impl Ash.Resource.Change
  def change(changeset, _opts, context) do
    Ash.Changeset.before_action(changeset, fn changeset ->
      %{user_id: user_id, organization_id: organization_id} = changeset.data

      # Grants live in the organization's schema; the membership lives in the public one.
      opts = [
        actor: context.actor,
        tenant: Authorization.tenant_for(organization_id),
        authorize?: false
      ]

      grants = PrincipalGrant |> Ash.Query.filter(user_id == ^user_id) |> Ash.read!(opts)

      case release_principals(grants, changeset, opts) do
        :ok ->
          Enum.each(grants, &Ash.destroy!(&1, opts))
          changeset

        {:error, error} ->
          Ash.Changeset.add_error(changeset, error)
      end
    end)
  end

  defp release_principals(grants, changeset, opts) do
    grants
    |> held_by_nobody_else(opts)
    |> Enum.group_by(& &1.principal_type, & &1.principal_id)
    |> Enum.reduce_while(:ok, fn {type, principal_ids}, :ok ->
      case release(type, principal_ids, successor_id(type, changeset), opts) do
        :ok -> {:cont, :ok}
        {:error, error} -> {:halt, {:error, error}}
      end
    end)
  end

  # A principal that another member holds stays in use. An open invitation doesn't
  # count: nobody may ever accept it, and accepting it brings the principal back.
  defp held_by_nobody_else([], _opts), do: []

  defp held_by_nobody_else([%{user_id: user_id} | _] = grants, opts) do
    principal_ids = Enum.map(grants, & &1.principal_id)

    shared_ids =
      PrincipalGrant
      |> Ash.Query.filter(principal_id in ^principal_ids and user_id != ^user_id)
      |> Ash.read!(opts)
      |> MapSet.new(& &1.principal_id)

    Enum.reject(grants, &(&1.principal_id in shared_ids))
  end

  defp release(type, principal_ids, successor_id, opts) do
    resolver = ActorResolver.resolver_for(type)

    if resolver && Code.ensure_loaded?(resolver) && function_exported?(resolver, :release, 4) do
      resolver.release(principal_ids, successor_id, opts[:actor], opts[:tenant])
    else
      :ok
    end
  end

  defp successor_id(:practitioner, changeset),
    do: Ash.Changeset.get_argument(changeset, :reassign_to_practitioner_id)

  defp successor_id(_type, _changeset), do: nil
end
