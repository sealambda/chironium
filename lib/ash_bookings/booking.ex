defmodule AshBookings.Booking do
  @moduledoc """
  Takes and frees time. Every function runs inside the calling action's
  transaction, so an error undoes the whole booking.

  Locks are always taken in the same order (appointments by start, then
  schedules by ID), so simultaneous bookings wait for each other instead of
  deadlocking. The database constraint on allocations is the final guard.
  """

  require Ash.Query

  alias AshBookings.Availability
  alias AshBookings.Demand
  alias AshBookings.Error
  alias AshBookings.FreeTimes
  alias AshBookings.LocalTime
  alias AshBookings.Scope

  @doc """
  Runs `create` unless a record of `resource` already has this `request_id`, in
  which case it returns that record. Two simultaneous requests wait for each other.
  """
  def once(_scope, _resource, nil, create), do: create.()

  def once(%Scope{} = scope, resource, request_id, create) do
    repo = AshPostgres.DataLayer.Info.repo(resource, :mutate)
    repo.query!("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [request_id])

    resource
    |> Ash.Query.filter(request_id == ^request_id)
    |> Ash.read_one!(Scope.opts(scope))
    |> case do
      nil -> create.()
      existing -> {:replayed, existing}
    end
  end

  @doc "Locks the demand's schedules and picks one free schedule of each kind."
  def reserve(%Scope{} = scope, %Demand{} = demand, starts_at, except \\ []) do
    if DateTime.before?(starts_at, scope.now) do
      {:error, Error.exception(code: :in_the_past, starts_at: starts_at)}
    else
      lock_schedules(scope, demand)
      day = LocalTime.to_date(starts_at, scope.time_zone)
      availability = Availability.load(scope, Demand.schedules(demand), day, day, except)

      with {:error, code} <- FreeTimes.pick(availability, demand, starts_at, scope.time_zone),
           do: {:error, Error.exception(code: code, starts_at: starts_at)}
    end
  end

  @doc "Records the time an appointment takes from each schedule."
  def allocate(%Scope{} = scope, appointment, demand, schedules) do
    {from, to} = Demand.span(demand, appointment.starts_at)

    schedules
    |> Enum.sort_by(& &1.id)
    |> Enum.reduce_while(:ok, fn schedule, :ok ->
      scope.resources.allocation
      |> Ash.Changeset.for_create(
        :create,
        %{
          appointment_id: appointment.id,
          schedule_id: schedule.id,
          starts_at: from,
          ends_at: to
        },
        Scope.opts(scope)
      )
      |> Ash.create()
      |> continue()
    end)
  end

  @doc "Frees the time the appointments take. The rows stay as history."
  def release(%Scope{} = scope, appointments) do
    ids = Enum.map(appointments, & &1.id)

    scope.resources.allocation
    |> Ash.Query.filter(appointment_id in ^ids and active == true)
    |> Ash.read!(Scope.opts(scope))
    |> Enum.each(&update!(scope, &1, :release))
  end

  @doc "Locks the requested appointments and checks the preview before any change."
  def lock_for_change(%Scope{} = scope, changeset) do
    appointment = lock(scope, scope.resources.appointment, changeset.data.id)
    version = Ash.Changeset.get_argument(changeset, :version)

    cond do
      appointment.version != version ->
        {:error, Error.exception(code: :changed)}

      appointment.status != :booked ->
        {:error, Error.exception(code: :not_open)}

      Ash.Changeset.get_argument(changeset, :scope) == :later ->
        expected = Ash.Changeset.get_argument(changeset, :expected_series)
        later = lock_later(scope, appointment)
        appointments = [appointment | later]
        authorize = changeset.resource.__ash_bookings__().authorize_series

        with :ok <- if(authorize, do: authorize.(appointments, scope), else: :ok),
             :ok <- check_preview(appointments, expected) do
          {:ok, appointment, later}
        end

      true ->
        {:ok, appointment, []}
    end
  end

  defp check_preview(appointments, expected) do
    versions = Enum.map(appointments, &Map.take(&1, [:id, :version]))

    if is_list(expected) and Enum.sort(versions) == Enum.sort(expected),
      do: :ok,
      else: {:error, Error.exception(code: :changed)}
  end

  @doc "Locks one record and returns its current state."
  def lock(%Scope{} = scope, resource, id) do
    resource
    |> Ash.Query.filter(id == ^id)
    |> Ash.Query.lock(:for_update)
    |> Ash.read_one!(Scope.opts(scope) ++ [not_found_error?: true])
  end

  defp lock_later(_scope, %{series_id: nil}), do: []

  defp lock_later(%Scope{} = scope, appointment) do
    scope.resources.appointment
    |> Ash.Query.filter(
      series_id == ^appointment.series_id and starts_at > ^appointment.starts_at and
        status == :booked
    )
    |> Ash.Query.sort([:starts_at, :id])
    |> Ash.Query.lock(:for_update)
    |> Ash.read!(Scope.opts(scope))
  end

  @doc "Clients who still have a place in the appointments."
  def attendees(%Scope{} = scope, appointments) do
    ids = Enum.map(appointments, & &1.id)

    scope.resources.attendee
    |> Ash.Query.filter(appointment_id in ^ids and status != :cancelled)
    |> Ash.read!(Scope.opts(scope))
  end

  @doc "Cancels appointments, their clients' places, and frees their time."
  def cancel(%Scope{} = scope, appointments) do
    attendees = attendees(scope, appointments)
    release(scope, appointments)
    Enum.each(attendees, &update!(scope, &1, :release))
    {:ok, attendees}
  end

  @doc "Runs an internal update that needs no further checks."
  def update!(%Scope{} = scope, record, action, params \\ %{}) do
    record
    |> Ash.Changeset.for_update(action, params, Scope.opts(scope))
    |> Ash.update!()
  end

  defp lock_schedules(scope, demand) do
    ids = demand |> Demand.schedules() |> Enum.map(& &1.id)

    scope.resources.schedule
    |> Ash.Query.filter(id in ^ids)
    |> Ash.Query.sort(:id)
    |> Ash.Query.lock(:for_update)
    |> Ash.read!(Scope.opts(scope))
  end

  defp continue({:ok, _record}), do: {:cont, :ok}
  defp continue({:error, error}), do: {:halt, {:error, error}}
end
