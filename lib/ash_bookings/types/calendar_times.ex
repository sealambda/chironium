defmodule AshBookings.Types.CalendarTimes do
  @moduledoc "Available starts for one service on one calendar."

  use Ash.Type.NewType,
    subtype_of: :map,
    constraints: [
      fields: [
        service_id: [type: :uuid, allow_nil?: false],
        schedule_id: [type: :uuid, allow_nil?: false],
        times: [type: {:array, :utc_datetime}, allow_nil?: false]
      ]
    ]

  def graphql_type(_constraints), do: :calendar_times
end
