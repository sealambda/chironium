defmodule Chironium.Scheduling.Checks.OnOwnSchedule do
  @moduledoc "Restricts appointments to those that take time from the acting practitioner's schedule."

  use Ash.Policy.FilterCheck

  alias Chironium.Scheduling.StaffAccess

  @impl true
  def describe(_opts), do: "the appointment is on the actor's own schedule"

  @impl true
  def filter(actor, _authorizer, opts) do
    case {StaffAccess.practitioner_ids(actor), Keyword.get(opts, :through)} do
      {[], _through} ->
        false

      {ids, nil} ->
        expr(exists(allocations, active == true and schedule.practitioner_id in ^ids))

      {ids, :appointment} ->
        expr(exists(appointment.allocations, active == true and schedule.practitioner_id in ^ids))
    end
  end
end
