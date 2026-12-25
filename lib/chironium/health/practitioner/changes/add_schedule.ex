defmodule Chironium.Health.Practitioner.Changes.AddSchedule do
  @moduledoc """
  Gives every new practitioner a schedule, so they can be booked as soon as
  their weekly hours are set.
  """

  use Ash.Resource.Change

  @impl true
  def change(changeset, _opts, context) do
    Ash.Changeset.after_action(changeset, fn _changeset, practitioner ->
      Chironium.Scheduling.Switch.add_schedules([practitioner], Ash.Scope.to_opts(context))
      {:ok, practitioner}
    end)
  end
end
