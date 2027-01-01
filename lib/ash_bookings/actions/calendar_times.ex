defmodule AshBookings.Actions.CalendarTimes do
  @moduledoc "Loads hours, closures and allocations once for the visible calendar week."

  use Ash.Resource.Actions.Implementation

  require Ash.Query

  alias AshBookings.Availability
  alias AshBookings.Demand
  alias AshBookings.FreeTimes
  alias AshBookings.LocalTime
  alias AshBookings.Scope

  @impl true
  def run(%{arguments: args} = input, _opts, context) do
    scope = Scope.new(input.resource, context)
    first = args.from
    last = Date.add(first, 6)
    {_, latest} = LocalTime.days(first, last, scope.time_zone)
    services = services(scope, args.schedule_ids)
    schedules = services |> Enum.flat_map(& &1.schedules) |> Enum.uniq_by(& &1.id)
    availability = Availability.load(scope, schedules, first, last)
    visible = MapSet.new(args.schedule_ids)

    results =
      for service <- services,
          schedule <- service.schedules,
          schedule.id in visible,
          schedule.bookable,
          demand = Demand.for_schedules(scope, service, service.schedules, [schedule.id], :staff),
          demand.candidates != [] do
        times =
          FreeTimes.list_loaded(
            availability,
            demand,
            first,
            last,
            {scope.now, latest},
            scope.time_zone
          )

        %{
          service_id: service.id,
          schedule_id: schedule.id,
          times: Enum.map(times, & &1.starts_at)
        }
      end

    {:ok, results}
  end

  defp services(scope, ids) do
    # A visible schedule may need a room or staff member outside the current view.
    schedules = scope.resources.schedule |> Ash.Query.load(:bookable) |> Ash.Query.sort(:id)

    scope.resources.service
    |> Ash.Query.filter(exists(schedules, id in ^ids))
    |> Ash.Query.load(schedules: schedules)
    |> Ash.read!(Scope.opts(scope))
  end
end
