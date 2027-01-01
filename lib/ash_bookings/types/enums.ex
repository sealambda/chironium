defmodule AshBookings.Types.ScheduleKind do
  @moduledoc "What a schedule belongs to."
  use Ash.Type.Enum, values: [:staff, :room, :equipment]
  def graphql_type(_constraints), do: :schedule_kind
end

defmodule AshBookings.Types.AppointmentStatus do
  @moduledoc "Whether an appointment is still to come, took place, or was cancelled."
  use Ash.Type.Enum, values: [:booked, :fulfilled, :cancelled]
  def graphql_type(_constraints), do: :appointment_status
end

defmodule AshBookings.Types.AttendeeStatus do
  @moduledoc "Whether a client is expected, came, cancelled, or didn't come."
  use Ash.Type.Enum, values: [:booked, :arrived, :cancelled, :no_show]
  def graphql_type(_constraints), do: :attendee_status
end

defmodule AshBookings.Types.SeriesScope do
  @moduledoc "Whether a change applies to one appointment, or to it and all later ones of its series."
  use Ash.Type.Enum, values: [:one, :later]
  def graphql_type(_constraints), do: :series_scope
end

defmodule AshBookings.Types.OccurrenceStatus do
  @moduledoc """
  Whether a date of a series is free, or why not. `:skipped` means that the
  clocks jump over the time on that date.
  """
  use Ash.Type.Enum,
    values: [:free, :taken, :closed, :outside_hours, :in_the_past, :not_bookable, :skipped]

  def graphql_type(_constraints), do: :occurrence_status
end
