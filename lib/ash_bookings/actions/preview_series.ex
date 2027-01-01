defmodule AshBookings.Actions.PreviewSeries do
  @moduledoc """
  Lists the dates of a series and which are not free, so that staff can skip
  them or pick another time before booking. Every date is with the same staff
  member, named in `staff_id`. Nothing is reserved.
  """

  use Ash.Resource.Actions.Implementation

  alias AshBookings.Demand
  alias AshBookings.FreeTimes
  alias AshBookings.LocalTime
  alias AshBookings.Scope
  alias AshBookings.SeriesStaff

  @impl true
  def run(%{arguments: arguments} = input, _opts, context) do
    scope = Scope.new(input.resource, context)

    with {:ok, service} <-
           Ash.get(scope.resources.service, arguments.service_id, Scope.opts(scope)) do
      first = LocalTime.to_local(arguments.starts_at, scope.time_zone)

      # Counts weeks on the wall clock, so 18:00 stays 18:00 all year.
      occurrences =
        for index <- 0..(arguments.occurrences - 1) do
          local = NaiveDateTime.add(first, index * arguments.interval_weeks * 7, :day)
          {NaiveDateTime.to_date(local), LocalTime.to_instant(local, scope.time_zone)}
        end

      demand = Demand.for_service(scope, service, arguments[:schedule_id])

      dates =
        SeriesStaff.load(
          scope,
          demand,
          for({_date, {:ok, at}} <- occurrences, not DateTime.before?(at, scope.now), do: at)
        )

      demand = SeriesStaff.choose(scope, demand, dates)
      {:ok, Enum.map(occurrences, &occurrence(&1, scope, demand, dates))}
    end
  end

  defp occurrence({date, {:ok, starts_at}}, scope, demand, dates) do
    %{
      date: date,
      starts_at: starts_at,
      status: status(scope, demand, starts_at, dates[starts_at]),
      staff_id: staff_id(demand)
    }
  end

  defp occurrence({date, :skipped}, _scope, demand, _dates),
    do: %{date: date, starts_at: nil, status: :skipped, staff_id: staff_id(demand)}

  # Only dates that are still to come were loaded.
  defp status(_scope, _demand, _starts_at, nil), do: :in_the_past

  defp status(scope, demand, starts_at, availability) do
    case FreeTimes.pick(availability, demand, starts_at, scope.time_zone) do
      {:ok, _schedules} -> :free
      {:error, reason} -> reason
    end
  end

  defp staff_id(demand) do
    case Demand.staff(demand) do
      [schedule] -> schedule.id
      _none -> nil
    end
  end
end
