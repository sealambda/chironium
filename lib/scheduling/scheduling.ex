defmodule Scheduling do
  @moduledoc """
  Booking behavior for resources an application owns.

  Each entity has a module to `use` in the application's resource:
  `Scheduling.Service`, `Scheduling.Schedule`, `Scheduling.ServiceSchedule`,
  `Scheduling.WorkingHours`, `Scheduling.Closure`, `Scheduling.Appointment`,
  `Scheduling.Series`, `Scheduling.Attendee` and `Scheduling.Allocation`.

  This library depends on Ash and PostgreSQL only, never on the application.
  """

  alias Scheduling.Demand
  alias Scheduling.FreeTimes
  alias Scheduling.Scope
  alias Scheduling.Sessions

  @doc "Times a client can book online for an individual service, between two local dates."
  def client_free_times(%Scope{} = scope, service, schedule_id, first_day, last_day) do
    if Scheduling.Rules.client_bookable?(service) do
      demand = Demand.for_service(scope, service, schedule_id, :client)
      window = Scheduling.Rules.client_window(scope, service)
      FreeTimes.list(scope, demand, first_day, last_day, window)
    else
      []
    end
  end

  @doc "Group sessions a client can join online, with their `places_left`."
  defdelegate open_sessions(scope, service), to: Sessions, as: :open
end
