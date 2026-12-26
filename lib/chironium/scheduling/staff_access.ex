defmodule Chironium.Scheduling.StaffAccess do
  @moduledoc """
  Which schedules a staff member may change. Practitioners manage their own;
  owners and power users manage everyone's.
  """

  alias Chironium.Accounts.Authorization

  # Matched by struct name, like the policy checks: a struct pattern would be a
  # compile-time cycle.
  @doc "IDs of the practitioners an actor acts as."
  def practitioner_ids(%{__struct__: Chironium.Health.Practitioner} = practitioner),
    do: practitioner.__metadata__[:practitioner_ids] || [practitioner.id]

  def practitioner_ids(_actor), do: []

  @doc "Whether the actor manages every schedule."
  def manages_all?(%{__struct__: Chironium.Accounts.User, id: user_id}, tenant) do
    case Authorization.organization_id_from_tenant(tenant) do
      {:ok, organization_id} -> Authorization.power_user?(user_id, organization_id)
      :error -> false
    end
  end

  def manages_all?(_actor, _tenant), do: false
end
