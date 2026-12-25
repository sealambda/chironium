defmodule Chironium.Scheduling.Checks.AppointmentVisibleToActor do
  @moduledoc """
  A practitioner sees appointments on their own schedule and those of patients
  whose care team they belong to. The calendar shows the rest as busy.
  """

  use Ash.Policy.FilterCheck

  alias Chironium.Scheduling.StaffAccess

  @impl true
  def describe(_opts), do: "the appointment is the actor's own or one of their patients'"

  @impl true
  def filter(actor, _authorizer, _opts) do
    case StaffAccess.practitioner_ids(actor) do
      [] ->
        false

      ids ->
        expr(
          exists(allocations, schedule.practitioner_id in ^ids) or
            exists(
              attendees.patient.care_teams,
              status == :active and
                exists(participants, active == true and practitioner_id in ^ids)
            )
        )
    end
  end
end
