defmodule Chironium.Accounts.ActorResolver do
  @moduledoc """
  Resolves a User into their domain principal within a tenant.

  Resolution is driven by `PrincipalGrant` records and a registry of
  `PrincipalResolver` implementations configured at

      config :chironium, Chironium.Accounts.ActorResolver,
        principal_resolvers: %{
          practitioner: MyApp.Health.PrincipalResolver,
          ...
        }

  Each downstream domain supplies its own resolver module so that the
  Accounts domain never depends on Health (or any other) domain.
  """

  require Ash.Query

  @doc """
  Resolves a user to their domain actor for the given tenant.

  Looks up the user's active `PrincipalGrant` records of the requested types
  and delegates to the matching `PrincipalResolver`. Falls back to the
  original `%User{}` when no resolver succeeds.

  ## Options

    * `:principal_types` (required) - the principal types to consider, in
      order of preference. Each endpoint passes only the types it serves, so a
      user who is both Patient and Practitioner never resolves to the wrong
      role.
  """
  def resolve(user, tenant, opts) do
    principal_types = Keyword.fetch!(opts, :principal_types)
    grants = active_grants(user.id, principal_types, tenant)

    case grants do
      [] ->
        user

      _ ->
        resolve_from_grants(grants, principal_types, user, tenant)
    end
  end

  @doc "Returns the `PrincipalResolver` registered for a principal type, or `nil`."
  def resolver_for(principal_type) do
    :chironium
    |> Application.get_env(__MODULE__, [])
    |> Keyword.get(:principal_resolvers, %{})
    |> Map.get(principal_type)
  end

  @doc "Brings back the principals of a member's new grants whose former holder had left the organization."
  def restore_principals(grants, actor, tenant) do
    grants
    |> Enum.group_by(& &1.principal_type, & &1.principal_id)
    |> Enum.each(fn {type, principal_ids} ->
      resolver = resolver_for(type)

      if resolver && Code.ensure_loaded?(resolver) && function_exported?(resolver, :restore, 3),
        do: resolver.restore(principal_ids, actor, tenant)
    end)
  end

  defp resolve_from_grants(grants, principal_types, user, tenant) do
    grants_by_type = Enum.group_by(grants, & &1.principal_type)

    Enum.find_value(principal_types, fn type ->
      with resolver when not is_nil(resolver) <- resolver_for(type),
           [_ | _] = type_grants <- Map.get(grants_by_type, type, []) do
        ids = Enum.map(type_grants, & &1.principal_id)
        try_resolve(resolver, ids, ids, user, tenant)
      else
        _ -> nil
      end
    end) || user
  end

  # Try each principal ID in order until a resolver succeeds.
  defp try_resolve(_resolver, [], _all_ids, _user, _tenant), do: nil

  defp try_resolve(resolver, [id | rest], all_ids, user, tenant) do
    case resolver.resolve(id, all_ids, user, tenant) do
      {:ok, principal} -> principal
      :error -> try_resolve(resolver, rest, all_ids, user, tenant)
    end
  end

  defp active_grants(user_id, principal_types, tenant) do
    Chironium.Accounts.PrincipalGrant
    |> Ash.Query.filter(
      user_id == ^user_id and active == true and principal_type in ^principal_types
    )
    |> Ash.read!(authorize?: false, tenant: tenant)
  end
end
