defmodule Scheduling.Changes.Move do
  @moduledoc """
  Moves an appointment to another time or schedule. With `scope: :later`, the
  later ones of its series shift by the same number of days and hours.

  The old times are freed first, so an appointment can move to a time that
  overlaps its own. If any new time is not free, nothing moves. Clients marked as
  no-shows are expected again at the new time.
  """

  use Ash.Resource.Change

  alias Ash.Changeset
  alias Scheduling.Booking
  alias Scheduling.Demand
  alias Scheduling.Error
  alias Scheduling.Listener
  alias Scheduling.LocalTime
  alias Scheduling.Scope

  @impl true
  def change(changeset, _opts, context) do
    scope = Scope.new(changeset.resource, context)

    changeset
    |> Changeset.before_action(&reserve(&1, scope))
    |> Changeset.after_action(&record(&1, &2, scope))
  end

  defp reserve(changeset, scope) do
    starts_at = Changeset.get_argument(changeset, :starts_at)
    schedule_id = Changeset.get_argument(changeset, :schedule_id)
    version = Changeset.get_argument(changeset, :version)

    with {:ok, appointment} <- Booking.lock_open(scope, changeset.data.id, version),
         later = later(changeset, scope, appointment),
         {:ok, targets} <- targets([appointment | later], appointment, starts_at, scope),
         {:ok, [{_appointment, demand, _start, _schedules} | _] = moves} <-
           pick(scope, targets, schedule_id) do
      changeset
      |> Changeset.force_change_attributes(%{
        starts_at: starts_at,
        ends_at: Demand.ends_at(demand, starts_at),
        version: appointment.version + 1
      })
      |> Changeset.put_context(:scheduling, %{moves: moves})
    else
      {:error, error} -> Changeset.add_error(changeset, error)
    end
  end

  defp later(changeset, scope, appointment) do
    if Changeset.get_argument(changeset, :scope) == :later,
      do: Booking.lock_later(scope, appointment),
      else: []
  end

  # Shifts wall-clock times, so 18:00 stays 18:00 across a clock change.
  defp targets(appointments, moved, starts_at, scope) do
    old = LocalTime.to_local(moved.starts_at, scope.time_zone)
    shift = NaiveDateTime.diff(LocalTime.to_local(starts_at, scope.time_zone), old)

    Enum.reduce_while(appointments, {:ok, []}, fn appointment, {:ok, targets} ->
      local = LocalTime.to_local(appointment.starts_at, scope.time_zone)

      case target(appointment, moved, starts_at, NaiveDateTime.add(local, shift), scope) do
        {:ok, target} ->
          {:cont, {:ok, targets ++ [{appointment, target}]}}

        :skipped ->
          {:halt,
           {:error, Error.exception(code: :outside_hours, starts_at: appointment.starts_at)}}
      end
    end)
  end

  defp target(%{id: id}, %{id: id}, starts_at, _local, _scope), do: {:ok, starts_at}

  defp target(_later, _moved, _starts_at, local, scope),
    do: LocalTime.to_instant(local, scope.time_zone)

  # None of the moving appointments blocks another one's new time.
  defp pick(scope, targets, schedule_id) do
    moving = Enum.map(targets, fn {appointment, _start} -> appointment.id end)

    Enum.reduce_while(targets, {:ok, []}, fn {appointment, start}, {:ok, moves} ->
      demand = Demand.for_appointment(scope, appointment, schedule_id)

      case Booking.reserve(scope, demand, start, moving) do
        {:ok, schedules} -> {:cont, {:ok, moves ++ [{appointment, demand, start, schedules}]}}
        {:error, error} -> {:halt, {:error, error}}
      end
    end)
  end

  defp record(changeset, moved, scope) do
    %{moves: moves} = changeset.context.scheduling
    # Releasing the old schedules makes them indistinguishable from earlier ones.
    new_staff = new_staff(moves, scope)
    Booking.release(scope, Enum.map(moves, fn {appointment, _, _, _} -> appointment end))

    moves
    |> Enum.reduce_while({:ok, []}, fn {appointment, demand, start, schedules}, {:ok, done} ->
      appointment = reschedule(scope, appointment, moved, demand, start)

      case Booking.allocate(scope, appointment, demand, schedules) do
        :ok -> {:cont, {:ok, done ++ [appointment]}}
        {:error, error} -> {:halt, {:error, error}}
      end
    end)
    |> case do
      {:ok, appointments} ->
        attendees = scope |> Booking.attendees(appointments) |> Enum.map(&expect(&1, scope))

        new_time? = DateTime.compare(moved.starts_at, changeset.data.starts_at) != :eq

        with :ok <-
               Listener.announce(:moved, appointments, attendees, scope,
                 new_time?: new_time?,
                 new_staff: new_staff
               ),
             do: {:ok, moved}

      {:error, error} ->
        {:error, error}
    end
  end

  defp new_staff(moves, scope) do
    for {appointment, _demand, _start, schedules} <- moves,
        %{allocations: allocations} =
          Ash.load!(appointment, [allocations: :schedule], Scope.opts(scope)),
        old = for(%{active: true, schedule: %{kind: :staff, id: id}} <- allocations, do: id),
        Enum.any?(schedules, &(&1.kind == :staff and &1.id not in old)),
        do: appointment.id
  end

  defp expect(%{status: :no_show} = attendee, scope),
    do: Booking.update!(scope, attendee, :expect_again)

  defp expect(attendee, _scope), do: attendee

  defp reschedule(_scope, %{id: id}, %{id: id} = moved, _demand, _start), do: moved

  defp reschedule(scope, later, _moved, demand, start) do
    Booking.update!(scope, later, :reschedule, %{
      starts_at: start,
      ends_at: Demand.ends_at(demand, start)
    })
  end
end
