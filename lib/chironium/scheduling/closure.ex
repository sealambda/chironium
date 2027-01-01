defmodule Chironium.Scheduling.Closure do
  @moduledoc "Time off for one schedule, or a closure of the whole organization."

  use Chironium.Scheduling.Resource, type: :closure
  use AshBookings.Closure, schedule: Chironium.Scheduling.Schedule

  postgres do
    table "closures"
  end

  graphql do
    queries do
      list :list_closures, :upcoming, paginate_with: nil
    end

    mutations do
      create :create_closure, :create
      destroy :delete_closure, :destroy
    end
  end

  paper_trail do
    # Closures are hard-deleted, so their versions must outlive the row.
    reference_source? false
  end

  actions do
    read :upcoming do
      description "Closures that end after `from`, or that have not ended yet."
      argument :from, :utc_datetime
      filter expr(ends_at > (^arg(:from) || now()))
      prepare build(sort: [starts_at: :asc])
    end
  end

  policies do
    policy action_type(:read) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end

    # Only power users, bypassed above, change settings.
    policy action_type([:create, :destroy]) do
      forbid_if always()
    end
  end
end
