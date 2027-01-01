defmodule AshBookings do
  @moduledoc """
  Booking behavior for resources an application owns.

  Each entity has a module to `use` in the application's resource:
  `AshBookings.Service`, `AshBookings.Schedule`, `AshBookings.ServiceSchedule`,
  `AshBookings.WorkingHours`, `AshBookings.Closure`, `AshBookings.Appointment`,
  `AshBookings.Series`, `AshBookings.Attendee` and `AshBookings.Allocation`.

  This library depends on Ash and PostgreSQL only, never on the application.
  """

  alias AshBookings.Demand
  alias AshBookings.FreeTimes
  alias AshBookings.Scope
  alias AshBookings.Sessions

  @doc "Times a client can book online for an individual service, between two local dates."
  def client_free_times(%Scope{} = scope, service, schedule_id, first_day, last_day) do
    if AshBookings.Rules.client_bookable?(service) do
      demand = Demand.for_service(scope, service, schedule_id, :client)
      window = AshBookings.Rules.client_window(scope, service)
      FreeTimes.list(scope, demand, first_day, last_day, window)
    else
      []
    end
  end

  @doc "Group sessions a client can join online, with their `places_left`."
  defdelegate open_sessions(scope, service), to: Sessions, as: :open
end
