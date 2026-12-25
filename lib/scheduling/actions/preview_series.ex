defmodule Scheduling.Actions.PreviewSeries do
  @moduledoc """
  Lists the dates of a series and which are not free, so that staff can skip
  them or pick another time before booking. Nothing is reserved.
  """

  use Ash.Resource.Actions.Implementation

  alias Scheduling.Availability
  alias Scheduling.Demand
  alias Scheduling.FreeTimes
  alias Scheduling.LocalTime
  alias Scheduling.Scope

  @impl true
  def run(%{arguments: arguments} = input, _opts, context) do
    scope = Scope.new(input.resource, context)

    with {:ok, service} <-
           Ash.get(scope.resources.service, arguments.service_id, Scope.opts(scope)) do
      demand = Demand.for_service(scope, service, arguments[:schedule_id])
      first = LocalTime.to_local(arguments.starts_at, scope.time_zone)

      # Counts weeks on the wall clock, so 18:00 stays 18:00 all year.
      {:ok,
       for index <- 0..(arguments.occurrences - 1) do
         local = NaiveDateTime.add(first, index * arguments.interval_weeks * 7, :day)
         occurrence(scope, demand, local)
       end}
    end
  end

  defp occurrence(scope, demand, local) do
    date = NaiveDateTime.to_date(local)

    case LocalTime.to_instant(local, scope.time_zone) do
      {:ok, starts_at} ->
        %{date: date, starts_at: starts_at, status: status(scope, demand, starts_at, date)}

      :skipped ->
        %{date: date, starts_at: nil, status: :skipped}
    end
  end

  defp status(scope, demand, starts_at, date) do
    if DateTime.before?(starts_at, scope.now) do
      :in_the_past
    else
      availability = Availability.load(scope, Demand.schedules(demand), date, date)

      case FreeTimes.pick(availability, demand, starts_at, scope.time_zone) do
        {:ok, _schedules} -> :free
        {:error, reason} -> reason
      end
    end
  end
end
