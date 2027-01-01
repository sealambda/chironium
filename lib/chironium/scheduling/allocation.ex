defmodule Chironium.Scheduling.Allocation do
  @moduledoc """
  The time an appointment takes from a practitioner, room or piece of equipment.

  Every staff member can read these, to see when everyone is busy. The
  `appointment` behind one is empty unless they may see it.
  """

  use Chironium.Scheduling.Resource, type: :allocation

  use AshBookings.Allocation,
    table: "allocations",
    appointment: Chironium.Scheduling.Appointment,
    schedule: Chironium.Scheduling.Schedule,
    schedule_read_action: :read_including_archived

  postgres do
    custom_indexes do
      index [:appointment_id]
    end
  end

  graphql do
    nullable_fields [:appointment]

    queries do
      list :list_calendar, :calendar, paginate_with: nil
      list :list_orphaned_allocations, :orphaned, paginate_with: nil
    end
  end

  actions do
    defaults [:read]

    read :calendar do
      description "Everything that takes time between two instants."
      argument :from, :utc_datetime, allow_nil?: false
      argument :to, :utc_datetime, allow_nil?: false
      filter expr(active == true and starts_at < ^arg(:to) and ends_at > ^arg(:from))
      prepare build(sort: [starts_at: :asc])
    end

    read :orphaned do
      description "Upcoming appointments with a practitioner or room that can no longer be booked."

      filter expr(
               active == true and ends_at > now() and schedule.bookable == false and
                 appointment.status == :booked
             )

      prepare build(sort: [starts_at: :asc])
    end
  end

  policies do
    policy action_type(:read) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end

    # The library takes and frees time without authorization.
    policy action_type([:create, :update]) do
      forbid_if always()
    end
  end
end
