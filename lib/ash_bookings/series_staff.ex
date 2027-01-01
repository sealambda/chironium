defmodule AshBookings.SeriesStaff do
  @moduledoc """
  Picks one staff member for a whole series, so that a client who doesn't choose
  one still sees the same person on every date.
  """

  alias AshBookings.Availability
  alias AshBookings.Demand
  alias AshBookings.FreeTimes
  alias AshBookings.LocalTime
  alias AshBookings.Scope

  @doc "Loads what is free on the day of each start."
  def load(%Scope{} = scope, demand, starts) do
    Map.new(starts, fn starts_at ->
      day = LocalTime.to_date(starts_at, scope.time_zone)
      {starts_at, Availability.load(scope, Demand.schedules(demand), day, day)}
    end)
  end

  @doc """
  Narrows the demand to the staff member who is free on most of the dates, and
  among those to the one with the fewest appointments on them.
  """
  def choose(%Scope{} = scope, demand, dates) do
    case Demand.staff(demand) do
      [_, _ | _] = staff ->
        Demand.with_staff(demand, Enum.min_by(staff, &rank(scope, demand, dates, &1)))

      _decided ->
        demand
    end
  end

  defp rank(scope, demand, dates, schedule) do
    demand = Demand.with_staff(demand, schedule)

    Enum.reduce(dates, {0, 0}, fn {starts_at, availability}, {conflicts, load} ->
      free? =
        match?({:ok, _}, FreeTimes.pick(availability, demand, starts_at, scope.time_zone))

      day = LocalTime.to_date(starts_at, scope.time_zone)
      span = LocalTime.days(day, day, scope.time_zone)

      {if(free?, do: conflicts, else: conflicts + 1),
       load + Availability.load_during(availability, schedule.id, span)}
    end)
  end
end
