defmodule AshBookings.FreeTimes do
  @moduledoc """
  Calculates the times at which everything a demand needs is free. Nothing is
  stored, so the result can't go stale.
  """

  alias AshBookings.Availability
  alias AshBookings.Demand
  alias AshBookings.LocalTime
  alias AshBookings.Rules
  alias AshBookings.Scope

  @max_days 62

  @doc """
  Free times between two local dates, at most #{@max_days} days, that start within
  `{earliest, latest}`. Each has `starts_at`, `ends_at` and `schedule_ids`: the
  free schedules of the first kind, usually staff.
  """
  def list(scope, demand, first, last, window, except \\ [])

  def list(_scope, %Demand{candidates: []}, _first, _last, _window, _except), do: []

  def list(%Scope{} = scope, %Demand{} = demand, first, last, window, except) do
    last = Enum.min([last, Date.add(first, @max_days - 1)], Date)

    if Date.after?(first, last) do
      []
    else
      availability = Availability.load(scope, Demand.schedules(demand), first, last, except)

      list_loaded(availability, demand, first, last, window, scope.time_zone)
    end
  end

  @doc "Calculates times from availability shared across calendar columns."
  def list_loaded(availability, demand, first, last, window, time_zone) do
    availability
    |> starts(demand, first, last, time_zone)
    |> Enum.filter(&Rules.within?(&1, window))
    |> Enum.flat_map(&free_time(availability, demand, &1))
  end

  @doc "Whether `starts_at` is one of the times the service steps through on `day`, free or not."
  def on_grid?(_scope, %Demand{candidates: []}, _starts_at, _day), do: false

  def on_grid?(%Scope{} = scope, %Demand{} = demand, starts_at, day) do
    availability = Availability.load(scope, Demand.schedules(demand), day, day)
    starts_at in starts(availability, demand, day, day, scope.time_zone)
  end

  @doc """
  Picks one free schedule of each kind for `starts_at`, or says why there is none.
  """
  def pick(_availability, %Demand{candidates: []}, _starts_at, _time_zone),
    do: {:error, :not_bookable}

  def pick(availability, %Demand{} = demand, starts_at, time_zone) do
    span = Demand.span(demand, starts_at)

    Enum.reduce_while(demand.candidates, {:ok, []}, fn {kind, schedules}, {:ok, picked} ->
      case free(availability, schedules, span) do
        [] ->
          {:halt, {:error, reason(availability, schedules, span)}}

        free ->
          chosen =
            if kind == :staff and demand.balance?,
              do: least_booked(availability, free, starts_at, time_zone),
              else: hd(free)

          {:cont, {:ok, [chosen | picked]}}
      end
    end)
  end

  defp free_time(availability, demand, starts_at) do
    span = Demand.span(demand, starts_at)

    free = Enum.map(demand.candidates, fn {_kind, all} -> free(availability, all, span) end)

    if Enum.any?(free, &(&1 == [])) do
      []
    else
      [
        %{
          starts_at: starts_at,
          ends_at: Demand.ends_at(demand, starts_at),
          schedule_ids: Enum.map(hd(free), & &1.id)
        }
      ]
    end
  end

  # Steps through wall-clock times, so the clocks changing never shifts the grid.
  defp starts(availability, demand, first, last, time_zone) do
    [{_kind, schedules} | _] = demand.candidates

    schedules
    |> Enum.flat_map(&Availability.windows(availability, &1.id))
    |> Enum.uniq()
    |> Enum.filter(fn {from, _to} ->
      date = NaiveDateTime.to_date(from)
      not Date.before?(date, first) and not Date.after?(date, last)
    end)
    |> Enum.flat_map(&steps(&1, demand.interval))
    |> Enum.uniq()
    |> Enum.sort(NaiveDateTime)
    |> Enum.flat_map(fn local ->
      case LocalTime.to_instant(local, time_zone) do
        {:ok, instant} -> [instant]
        :skipped -> []
      end
    end)
  end

  defp steps({from, to}, interval) do
    from
    |> Stream.iterate(&NaiveDateTime.add(&1, interval, :minute))
    |> Enum.take_while(&NaiveDateTime.before?(&1, to))
  end

  defp free(availability, schedules, span),
    do: Enum.filter(schedules, &(Availability.check(availability, &1.id, span) == :free))

  defp least_booked(availability, schedules, starts_at, time_zone) do
    day = LocalTime.to_date(starts_at, time_zone)
    span = LocalTime.days(day, day, time_zone)
    Enum.min_by(schedules, &Availability.load_during(availability, &1.id, span))
  end

  # The most useful reason comes first: a taken time means another one may be free.
  defp reason(availability, schedules, span) do
    reasons = Enum.map(schedules, &Availability.check(availability, &1.id, span))
    Enum.find([:taken, :closed, :outside_hours], &(&1 in reasons))
  end
end
