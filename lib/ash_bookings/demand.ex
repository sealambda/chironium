defmodule AshBookings.Demand do
  @moduledoc """
  What an appointment needs: how long it takes, with setup and cleanup, and one
  schedule of each kind, chosen among `candidates`.
  """

  require Ash.Query

  alias AshBookings.Rules
  alias AshBookings.Scope

  @enforce_keys [:duration, :setup, :cleanup, :interval, :candidates]
  defstruct [:duration, :setup, :cleanup, :interval, :candidates, balance?: false]

  # Staff hours decide which times are offered; rooms and equipment only narrow them.
  @kinds [:staff, :room, :equipment]

  @doc """
  What a new appointment for `service` needs. `chosen` is a schedule ID, or a list
  of them, and each picks one schedule of its kind. `nil` picks nothing.
  The `:client` audience leaves out the staff who aren't offered to clients.
  """
  def for_service(%Scope{} = scope, service, chosen, audience \\ :staff) do
    chosen = chosen |> List.wrap() |> Enum.reject(&is_nil/1)
    for_schedules(scope, service, linked_schedules(scope, service.id), chosen, audience)
  end

  @doc "Builds a demand from the service's preloaded schedules."
  def for_schedules(scope, service, schedules, chosen, audience) do
    kinds = Enum.map(schedules, & &1.kind)

    %__MODULE__{
      duration: service.duration_minutes,
      setup: service.setup_minutes,
      cleanup: service.cleanup_minutes,
      interval: service.interval_minutes,
      # A service whose only staff member left still needs one, so it can't be booked.
      candidates:
        schedules
        |> Enum.filter(
          &(&1.bookable and (audience == :staff or Rules.offered?(scope, service, &1)))
        )
        |> then(&Enum.reduce(chosen, &1, fn id, schedules -> choose(schedules, id) end))
        |> group()
        # Rooms alone can't be booked: somebody has to be there.
        |> require_kinds([:staff | kinds]),
      # Without a choice, appointments are spread over the staff.
      balance?: chosen == []
    }
  end

  @doc """
  What an existing appointment needs to move. It keeps its own length, setup and
  cleanup, so later changes to the service don't affect it, and prefers the
  schedules it already has.
  """
  def for_appointment(%Scope{} = scope, appointment, schedule_id) do
    appointment =
      Ash.load!(appointment, [:service, allocations: [schedule: :bookable]], Scope.opts(scope))

    # The rest are where the appointment was before it moved.
    allocations = Enum.filter(appointment.allocations, & &1.active)
    [allocation | _] = allocations
    current = allocations |> Enum.map(& &1.schedule) |> Enum.filter(& &1.bookable)
    kinds = Enum.map(allocations, & &1.schedule.kind)

    others =
      scope
      |> linked_schedules(appointment.service_id)
      |> Enum.filter(&(&1.bookable and &1.kind in kinds))

    # Staff change only when asked to, while another free room is picked automatically.
    staff_id = Enum.find_value(allocations, &(&1.schedule.kind == :staff && &1.schedule_id))

    all = Enum.uniq_by(current ++ others, & &1.id)
    # A room deleted without a replacement is no longer needed, but staff always are.
    needed = Enum.filter(kinds, &(&1 == :staff or List.keymember?(group(all), &1, 0)))
    new_staff? = Enum.any?(all, &(&1.id == schedule_id and &1.kind == :staff))
    chosen = if(new_staff?, do: all, else: choose(all, staff_id)) |> choose(schedule_id)

    %__MODULE__{
      duration: DateTime.diff(appointment.ends_at, appointment.starts_at, :minute),
      setup: DateTime.diff(appointment.starts_at, allocation.starts_at, :minute),
      cleanup: DateTime.diff(allocation.ends_at, appointment.ends_at, :minute),
      interval: appointment.service.interval_minutes,
      candidates: chosen |> group() |> require_kinds(needed)
    }
  end

  @doc "Every schedule that could be used."
  def schedules(%__MODULE__{candidates: candidates}),
    do: Enum.flat_map(candidates, fn {_kind, schedules} -> schedules end)

  @doc "The staff who could be booked."
  def staff(%__MODULE__{candidates: candidates}) do
    case List.keyfind(candidates, :staff, 0) do
      {:staff, schedules} -> schedules
      nil -> []
    end
  end

  @doc "The same demand, for one staff member only."
  def with_staff(%__MODULE__{} = demand, schedule),
    do: %{
      demand
      | candidates: List.keyreplace(demand.candidates, :staff, 0, {:staff, [schedule]})
    }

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
