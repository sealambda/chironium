defmodule AshBookings.Sessions do
  @moduledoc "Group sessions: one appointment with several places."

  require Ash.Query

  alias AshBookings.Rules
  alias AshBookings.Scope

  @doc "Upcoming sessions of `service` that clients can still see online, full ones included."
  def open(%Scope{} = scope, service) do
    if service.staff_only do
      []
    else
      {earliest, latest} = Rules.client_window(scope, service)

      scope.resources.appointment
      |> Ash.Query.filter(
        service_id == ^service.id and places > 1 and status == :booked and
          starts_at >= ^earliest and starts_at < ^latest
      )
      |> Ash.Query.sort([:starts_at, :id])
      |> Ash.Query.load([:places_left])
      |> Ash.read!(Scope.opts(scope))
      |> going_ahead(scope)
    end
  end

  @doc """
  Leaves out sessions that staff still have to move or cancel, because someone or
  something they need is gone, or a closure was added later. Also leaves out those
  with a staff member who isn't offered to clients.
  """
  def going_ahead([], _scope), do: []

  def going_ahead(sessions, %Scope{} = scope) do
    sessions =
      Ash.load!(sessions, [:service, allocations: [schedule: :bookable]], Scope.opts(scope))

    kept = scope.resources.appointment.__ash_bookings__().keep
    from = sessions |> Enum.map(& &1.starts_at) |> Enum.min(DateTime)
    to = sessions |> Enum.map(& &1.ends_at) |> Enum.max(DateTime)

    closures =
      scope.resources.closure
      |> Ash.Query.filter(starts_at < ^to and ends_at > ^from)
      |> Ash.read!(Scope.opts(scope))

    Enum.filter(sessions, fn session ->
      schedules = for %{active: true, schedule: schedule} <- session.allocations, do: schedule

      # A session keeps some fields of the service as they were when it was scheduled.
      service = Map.merge(session.service, Map.take(session, kept))

      Enum.all?(schedules, &(&1.bookable and Rules.offered?(scope, service, &1))) and
        not Enum.any?(closures, &closes?(&1, session, schedules))
    end)
  end

  defp closes?(closure, session, schedules) do
    (is_nil(closure.schedule_id) or Enum.any?(schedules, &(&1.id == closure.schedule_id))) and
      DateTime.before?(closure.starts_at, session.ends_at) and
      DateTime.after?(closure.ends_at, session.starts_at)
  end
end
