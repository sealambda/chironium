defmodule Chironium.Health.PrincipalResolver do
  @moduledoc """
  Resolves `:practitioner` principal grants into `%Practitioner{}` actors.

  Implements `Chironium.Accounts.PrincipalResolver` so the Accounts domain
  can resolve practitioners without depending on the Health domain directly.
  """

  @behaviour Chironium.Accounts.PrincipalResolver

  require Ash.Query

  alias Chironium.Health.Practitioner

  @impl true
  def resolve(principal_id, all_ids, user, tenant) do
    case Ash.get(Chironium.Health.Practitioner, principal_id,
           authorize?: false,
           tenant: tenant
         ) do
      {:ok, nil} ->
        :error

      {:ok, practitioner} ->
        {:ok,
         practitioner
         |> Ash.Resource.put_metadata(:user, user)
         |> Ash.Resource.put_metadata(:practitioner_ids, all_ids)}

      _error ->
        :error
    end
  end

  @impl true
  def release(practitioner_ids, successor_id, actor, tenant) do
    Practitioner
    |> Ash.Query.filter(id in ^practitioner_ids)
    |> Ash.read!(tenant: tenant, authorize?: false)
    |> Enum.reduce_while(:ok, fn practitioner, :ok ->
      case retire(practitioner, successor_id, actor, tenant) do
        {:ok, _retired} -> {:cont, :ok}
        {:error, error} -> {:halt, {:error, error}}
      end
    end)
  end

  @impl true
  def restore(practitioner_ids, actor, tenant) do
    Practitioner
    |> Ash.Query.filter(id in ^practitioner_ids and active == false)
    |> Ash.read!(tenant: tenant, authorize?: false)
    |> Enum.each(fn practitioner ->
      practitioner
      |> Ash.Changeset.for_update(:update, %{active: true},
        actor: actor,
        tenant: tenant,
        authorize?: false
      )
      |> Ash.update!()
    end)
  end

  defp retire(practitioner, successor_id, actor, tenant) do
    practitioner
    |> Ash.Changeset.for_update(:retire, %{successor_id: successor_id},
      actor: actor,
      tenant: tenant,
      authorize?: false
    )
    |> Ash.update()
  end
end
