defmodule Chironium.Scheduling.Checks.JoinsOwnSession do
  @moduledoc "Passes when the `appointment_id` argument is on the acting practitioner's schedule."

  use Ash.Policy.SimpleCheck

  require Ash.Query

  alias Chironium.Scheduling.Allocation
  alias Chironium.Scheduling.StaffAccess

  @impl true
  def describe(_opts), do: "the session is on the actor's own schedule"

  @impl true
  def match?(actor, %{changeset: %Ash.Changeset{} = changeset}, _opts) do
    appointment_id = Ash.Changeset.get_argument(changeset, :appointment_id)

    case StaffAccess.practitioner_ids(actor) do
      [] ->
        false

      ids ->
        Allocation
        |> Ash.Query.filter(
          appointment_id == ^appointment_id and active == true and
            schedule.practitioner_id in ^ids
        )
        |> Ash.exists?(tenant: changeset.tenant, authorize?: false)
    end
  end

  def match?(_actor, _context, _opts), do: false
end
