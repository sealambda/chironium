defmodule Chironium.Scheduling.ServiceSchedule do
  @moduledoc "Which practitioners, rooms and equipment can provide which service."

  use Chironium.Scheduling.Resource, type: :service_schedule

  use AshBookings.ServiceSchedule,
    service: Chironium.Scheduling.Service,
    schedule: Chironium.Scheduling.Schedule

  postgres do
    table "service_schedules"
  end

  paper_trail do
    # Links are hard-deleted, so their versions must outlive the row.
    reference_source? false
  end

  policies do
    policy action_type(:read) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end

    policy action_type([:create, :destroy]) do
      forbid_if always()
    end
  end
end
