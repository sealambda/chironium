defmodule Scheduling.Demand do
  @moduledoc """
  What an appointment needs: how long it takes, with setup and cleanup, and one
  schedule of each kind, chosen among `candidates`.
  """

  require Ash.Query

  alias Scheduling.Scope

  @enforce_keys [:duration, :setup, :cleanup, :interval, :candidates]
  defstruct [:duration, :setup, :cleanup, :interval, :candidates, balance?: false]

  # Staff hours decide which times are offered; rooms and equipment only narrow them.
  @kinds [:staff, :room, :equipment]

  @doc "What a new appointment for `service` needs. `schedule_id` picks one schedule of its kind."
  def for_service(%Scope{} = scope, service, schedule_id) do
    schedules = linked_schedules(scope, service.id)
    kinds = Enum.map(schedules, & &1.kind)

    %__MODULE__{
      duration: service.duration_minutes,
      setup: service.setup_minutes,
      cleanup: service.cleanup_minutes,
      interval: service.interval_minutes,
      # A service whose only staff member left still needs one, so it can't be booked.
      candidates:
        schedules
        |> Enum.filter(& &1.bookable)
        |> choose(schedule_id)
        |> group()
        |> require_kinds(kinds),
      # Without a choice, appointments are spread over the staff.
      balance?: is_nil(schedule_id)
    }
  end

  @doc """
  What an existing appointment needs to move. It keeps its own length, setup and
  cleanup, so later changes to the service don't affect it, and prefers the
  schedules it already has. Requires `service` and `allocations: [schedule: :bookable]`.
  """
  def for_appointment(%Scope{} = scope, appointment, schedule_id) do
    [allocation | _] = appointment.allocations
    current = appointment.allocations |> Enum.map(& &1.schedule) |> Enum.filter(& &1.bookable)
    kinds = Enum.map(appointment.allocations, & &1.schedule.kind)

    others =
      scope
      |> linked_schedules(appointment.service_id)
      |> Enum.filter(&(&1.bookable and &1.kind in kinds))

    # Staff change only when asked to, while another free room is picked automatically.
    staff_id =
      Enum.find_value(appointment.allocations, &(&1.schedule.kind == :staff && &1.schedule_id))

    all = Enum.uniq_by(current ++ others, & &1.id)
    new_staff? = Enum.any?(all, &(&1.id == schedule_id and &1.kind == :staff))
    chosen = if(new_staff?, do: all, else: choose(all, staff_id)) |> choose(schedule_id)

    %__MODULE__{
      duration: DateTime.diff(appointment.ends_at, appointment.starts_at, :minute),
      setup: DateTime.diff(appointment.starts_at, allocation.starts_at, :minute),
      cleanup: DateTime.diff(allocation.ends_at, appointment.ends_at, :minute),
      interval: appointment.service.interval_minutes,
      candidates: chosen |> group() |> require_kinds(kinds)
    }
  end

  @doc "Every schedule that could be used."
  def schedules(%__MODULE__{candidates: candidates}),
    do: Enum.flat_map(candidates, fn {_kind, schedules} -> schedules end)

  @doc "When an appointment starting at `starts_at` ends for the client."
  def ends_at(demand, starts_at), do: DateTime.add(starts_at, demand.duration, :minute)

  @doc "The time taken from each schedule, including setup and cleanup."
  def span(demand, starts_at) do
    {DateTime.add(starts_at, -demand.setup, :minute),
     DateTime.add(starts_at, demand.duration + demand.cleanup, :minute)}
  end

  defp linked_schedules(scope, service_id) do
    scope.resources.schedule
    |> Ash.Query.filter(exists(service_schedules, service_id == ^service_id))
    |> Ash.Query.load(:bookable)
    |> Ash.Query.sort(:id)
    |> Ash.read!(Scope.opts(scope))
  end

  defp choose(schedules, nil), do: schedules

  defp choose(schedules, schedule_id) do
    case Enum.find(schedules, &(&1.id == schedule_id)) do
      nil -> []
      chosen -> [chosen | Enum.reject(schedules, &(&1.kind == chosen.kind))]
    end
  end

  defp group(schedules) do
    for kind <- @kinds,
        of_kind = Enum.filter(schedules, &(&1.kind == kind)),
        of_kind != [],
        do: {kind, of_kind}
  end

  defp require_kinds(candidates, kinds) do
    if Enum.all?(kinds, &List.keymember?(candidates, &1, 0)), do: candidates, else: []
  end
end
