defmodule Chironium.Scheduling.Switch do
  @moduledoc """
  Whether an organization uses scheduling. It is off by default, and only a
  server command changes it: `mix chironium.scheduling` or
  `Chironium.Release.switch_scheduling/2`.
  """

  require Ash.Query

  alias Chironium.Accounts.Authorization
  alias Chironium.Accounts.Organization
  alias Chironium.Health.Practitioner
  alias Chironium.Scheduling.Schedule

  @doc "Whether scheduling is on for the organization that owns `tenant`."
  def enabled?(tenant) do
    with {:ok, organization_id} <- Authorization.organization_id_from_tenant(tenant),
         {:ok, organization} <- Ash.get(Organization, organization_id, authorize?: false) do
      organization.scheduling_enabled
    else
      _ -> false
    end
  end

  @doc "The organization with this slug, if it uses scheduling."
  def fetch_organization(slug) do
    Organization
    |> Ash.Query.filter(slug == ^slug and scheduling_enabled == true)
    |> Ash.read_one(authorize?: false)
    |> case do
      {:ok, %Organization{} = organization} -> {:ok, organization}
      _ -> :error
    end
  end

  @doc """
  Switches scheduling on or off for the organization with this slug. Its data
  stays either way.
  """
  def set(slug, enabled?) do
    case Ash.get(Organization, [slug: slug], authorize?: false) do
      {:ok, organization} ->
        organization
        |> Ash.Changeset.for_update(:switch_scheduling, %{scheduling_enabled: enabled?},
          authorize?: false
        )
        |> Ash.Changeset.after_action(fn _changeset, organization ->
          if enabled?, do: add_missing_schedules(Authorization.tenant_for(organization.id))
          {:ok, organization}
        end)
        |> Ash.update()

      {:error, _not_found} ->
        {:error, "No organization has the slug \"#{slug}\"."}
    end
  end

  @doc "Creates a schedule for each of the practitioners."
  def add_schedules(practitioners, opts) do
    practitioners
    |> Enum.map(&%{kind: :staff, practitioner_id: &1.id})
    |> Ash.bulk_create!(
      Schedule,
      :create_for_practitioner,
      Keyword.merge(opts, authorize?: false, return_errors?: true)
    )
  end

  # Practitioners from before scheduling existed have no schedule yet.
  defp add_missing_schedules(tenant) do
    opts = [tenant: tenant, authorize?: false]
    present = Schedule |> Ash.read!(opts) |> MapSet.new(& &1.practitioner_id)

    Practitioner
    |> Ash.read!(opts)
    |> Enum.reject(&(&1.id in present))
    |> add_schedules(opts)
  end
end
