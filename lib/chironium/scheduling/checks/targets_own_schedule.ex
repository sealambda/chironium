defmodule Chironium.Scheduling.Checks.TargetsOwnSchedule do
  @moduledoc """
  Passes when the `schedule_id` argument is the acting practitioner's own
  schedule. `optional?: true` also passes when it is absent.
  """

  use Ash.Policy.SimpleCheck

  alias Chironium.Scheduling.Schedule
  alias Chironium.Scheduling.StaffAccess

  @impl true
  def describe(_opts), do: "the chosen schedule is the actor's own"

  @impl true
  def match?(actor, %{changeset: %Ash.Changeset{} = changeset}, opts) do
    case {StaffAccess.practitioner_ids(actor),
          Ash.Changeset.get_argument(changeset, :schedule_id)} do
      {[], _schedule_id} -> false
      {_ids, nil} -> Keyword.get(opts, :optional?, false)
      {ids, schedule_id} -> own?(schedule_id, ids, changeset.tenant)
    end
  end

  def match?(_actor, _context, _opts), do: false

  defp own?(schedule_id, practitioner_ids, tenant) do
    case Ash.get(Schedule, schedule_id, tenant: tenant, authorize?: false) do
      {:ok, schedule} -> schedule.practitioner_id in practitioner_ids
      _ -> false
    end
  end
end
