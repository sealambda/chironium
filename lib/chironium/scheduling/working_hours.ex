defmodule Chironium.Scheduling.WorkingHours do
  @moduledoc "A schedule's weekly hours, in the organization's local time."

  use Chironium.Scheduling.Resource, type: :working_hours
  use AshBookings.WorkingHours, schedule: Chironium.Scheduling.Schedule

  postgres do
    table "working_hours"
  end

  paper_trail do
    # Hours are hard-deleted, so their versions must outlive the row.
    reference_source? false
  end

  policies do
    policy action_type(:read) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end

    policy action_type([:create, :update, :destroy]) do
      forbid_if always()
    end
  end
end
