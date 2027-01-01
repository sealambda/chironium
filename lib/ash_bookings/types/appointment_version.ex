defmodule AshBookings.Types.AppointmentVersion do
  @moduledoc "An appointment and the version the caller reviewed."

  use Ash.Type.NewType,
    subtype_of: :map,
    constraints: [
      fields: [
        id: [type: :uuid, allow_nil?: false],
        version: [type: :integer, allow_nil?: false]
      ]
    ]

  def graphql_type(_constraints), do: :series_preview_version
  def graphql_input_type(_constraints), do: :series_preview_version_input
end
