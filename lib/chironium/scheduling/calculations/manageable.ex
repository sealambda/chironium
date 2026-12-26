defmodule Chironium.Scheduling.Calculations.Manageable do
  @moduledoc "Whether the actor can book, move and cancel on a schedule."

  use Ash.Resource.Calculation

  alias Chironium.Scheduling.StaffAccess

  @impl true
  def load(_query, _opts, _context), do: [:practitioner_id]

  @impl true
  def calculate(schedules, _opts, context) do
    ids = StaffAccess.practitioner_ids(context.actor)
    all? = StaffAccess.manages_all?(context.actor, context.tenant)
    Enum.map(schedules, &(all? or &1.practitioner_id in ids))
  end
end
