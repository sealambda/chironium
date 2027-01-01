defmodule AshBookings.Types.Occurrence do
  @moduledoc "One date of a series that is about to be booked."

  use Ash.Type.NewType,
    subtype_of: :map,
    constraints: [
      fields: [
        date: [type: :date, allow_nil?: false],
        starts_at: [type: :utc_datetime],
        status: [type: AshBookings.Types.OccurrenceStatus, allow_nil?: false],
        staff_id: [
          type: :uuid,
          description: "The staff member, the same on every date. Pass it on when booking."
        ]
      ]
    ]

  def graphql_type(_constraints), do: :series_occurrence
end
