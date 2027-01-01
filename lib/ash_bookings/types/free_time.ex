defmodule AshBookings.Types.FreeTime do
  @moduledoc "A time that can be booked, and which schedules are free then."

  use Ash.Type.NewType,
    subtype_of: :map,
    constraints: [
      fields: [
        starts_at: [type: :utc_datetime, allow_nil?: false],
        ends_at: [type: :utc_datetime, allow_nil?: false],
        schedule_ids: [type: {:array, :uuid}, allow_nil?: false]
      ]
    ]

  def graphql_type(_constraints), do: :free_time
end
