defmodule AshBookings.Availability do
  @moduledoc """
  When a set of schedules is open, closed and taken during a period, read from
  the database in one go.

  Rooms and equipment without weekly hours are open all day. Staff without
  weekly hours are never open.
  """

  require Ash.Query

  alias AshBookings.LocalTime
  alias AshBookings.Scope

  defstruct by_schedule: %{}

  @doc """
  Loads the days from `first` to `last`, in local time. Times taken by the
  appointments in `except` count as free.
  """
  def load(%Scope{} = scope, schedules, first, last, except \\ []) do
    ids = Enum.map(schedules, & &1.id)
    # A day of margin covers setup and cleanup that cross midnight.
    dates = Date.range(Date.add(first, -1), Date.add(last, 1))
    period = LocalTime.days(dates.first, dates.last, scope.time_zone)

    hours = scope |> read_hours(ids) |> Enum.group_by(& &1.schedule_id)
    closures = read_closures(scope, ids, period)
    taken = scope |> read_taken(ids, period, except) |> Enum.group_by(& &1.schedule_id)

    by_schedule =
      Map.new(schedules, fn schedule ->
        windows = windows(schedule, Map.get(hours, schedule.id, []), dates)

        {schedule.id,
         %{
           windows: windows,
           open: open(windows, scope.time_zone),
           closed: for(c <- closures, c.schedule_id in [nil, schedule.id], do: span(c)),
           taken: taken |> Map.get(schedule.id, []) |> Enum.map(&span/1)
         }}
      end)

    %__MODULE__{by_schedule: by_schedule}
  end

  @doc "Whether a schedule is free during a span, or why not."
  @spec check(%__MODULE__{}, String.t(), {DateTime.t(), DateTime.t()}) ::
          :free | :closed | :outside_hours | :taken
  def check(availability, schedule_id, span) do
    schedule = Map.fetch!(availability.by_schedule, schedule_id)

    cond do
      Enum.any?(schedule.closed, &overlap?(&1, span)) -> :closed
      not Enum.any?(schedule.open, &contains?(&1, span)) -> :outside_hours
      Enum.any?(schedule.taken, &overlap?(&1, span)) -> :taken
      true -> :free
    end
  end

  @doc "The schedule's opening windows in local time."
  def windows(availability, schedule_id),
    do: Map.fetch!(availability.by_schedule, schedule_id).windows

  @doc "How many appointments a schedule has during a span."
  def load_during(availability, schedule_id, span) do
    availability.by_schedule
    |> Map.fetch!(schedule_id)
    |> Map.fetch!(:taken)
    |> Enum.count(&overlap?(&1, span))
  end

  defp read_hours(scope, ids) do
    scope.resources.working_hours
    |> Ash.Query.filter(schedule_id in ^ids)
    |> Ash.read!(Scope.opts(scope))
  end

  defp read_closures(scope, ids, {from, to}) do
    scope.resources.closure
    |> Ash.Query.filter(
      (is_nil(schedule_id) or schedule_id in ^ids) and starts_at < ^to and ends_at > ^from
    )
    |> Ash.read!(Scope.opts(scope))
  end

  defp read_taken(scope, ids, {from, to}, except) do
    scope.resources.allocation
    |> Ash.Query.filter(
      active == true and schedule_id in ^ids and appointment_id not in ^except and
        starts_at < ^to and ends_at > ^from
    )
    |> Ash.read!(Scope.opts(scope))
  end

  defp windows(%{kind: :staff}, [], _dates), do: []

  defp windows(_schedule, [], dates) do
    Enum.map(dates, fn date ->
      midnight = NaiveDateTime.new!(date, ~T[00:00:00])
      {midnight, NaiveDateTime.add(midnight, 1, :day)}
    end)
  end

  defp windows(_schedule, hours, dates) do
    for date <- dates, h <- hours, h.weekday == Date.day_of_week(date) do
      {NaiveDateTime.new!(date, h.starts_at), NaiveDateTime.new!(date, h.ends_at)}
    end
  end

  defp open(windows, time_zone) do
    windows
    |> Enum.map(fn {from, to} ->
      {LocalTime.boundary(from, time_zone), LocalTime.boundary(to, time_zone)}
    end)
    |> Enum.sort_by(&elem(&1, 0), DateTime)
    |> Enum.reduce([], &merge/2)
  end

  # Joins windows that touch, so an appointment can span 9:00–13:00 and 13:00–17:00.
  defp merge({from, to}, [{last_from, last_to} | rest] = merged) do
    if DateTime.after?(from, last_to),
      do: [{from, to} | merged],
      else: [{last_from, Enum.max([to, last_to], DateTime)} | rest]
  end

  defp merge(window, []), do: [window]

  defp span(record), do: {record.starts_at, record.ends_at}

  # An end that equals a start is not an overlap: appointments can be back to back.
  defp overlap?({a_from, a_to}, {b_from, b_to}),
    do: DateTime.before?(a_from, b_to) and DateTime.before?(b_from, a_to)

  defp contains?({outer_from, outer_to}, {from, to}),
    do: not DateTime.before?(from, outer_from) and not DateTime.after?(to, outer_to)
end
