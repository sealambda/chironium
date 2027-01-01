defmodule AshBookings.Changes.BookSeries do
  @moduledoc """
  Books every date of a series as a normal appointment, all at once or not at
  all, and with the same staff member.
  """

  use Ash.Resource.Change

  alias Ash.Changeset
  alias AshBookings.Booking
  alias AshBookings.Demand
  alias AshBookings.Listener
  alias AshBookings.Scope
  alias AshBookings.SeriesStaff

  @impl true
  def change(changeset, _opts, context) do
    scope = Scope.from_related(changeset.resource, context)

    changeset
    |> Changeset.before_action(fn changeset ->
      request_id = Changeset.get_attribute(changeset, :request_id)

      case Booking.once(scope, changeset.resource, request_id, fn -> :new end) do
        :new -> changeset
        {:replayed, series} -> changeset |> Changeset.set_result({:ok, series}) |> replayed()
      end
    end)
    |> Changeset.after_action(fn changeset, series ->
      if changeset.context[:ash_bookings_replayed?],
        do: {:ok, series},
        else: book(changeset, series, scope)
    end)
  end

  defp replayed(changeset), do: Changeset.put_context(changeset, :ash_bookings_replayed?, true)

  defp book(changeset, series, scope) do
    # The same start twice fails like any other overlap, so no date is dropped unnoticed.
    starts = changeset |> Changeset.get_argument(:starts_at) |> Enum.sort(DateTime)
    staff_id = staff_id(changeset, starts, scope)

    starts
    |> Enum.reduce_while({:ok, []}, fn starts_at, {:ok, booked} ->
      case book_one(changeset, series, starts_at, staff_id, scope) do
        {:ok, appointment} -> {:cont, {:ok, booked ++ [appointment]}}
        {:error, error} -> {:halt, {:error, error}}
      end
    end)
    |> case do
      {:ok, appointments} ->
        attendees = Booking.attendees(scope, appointments)

        with :ok <- Listener.announce(:booked, appointments, attendees, scope),
             do: {:ok, series}

      {:error, error} ->
        {:error, error}
    end
  end

  # Booking each date checks again, under a lock, that this person is still free.
  defp staff_id(changeset, starts, scope) do
    chosen = Enum.map([:schedule_id, :staff_id], &Changeset.get_argument(changeset, &1))
    service_id = Changeset.get_argument(changeset, :service_id)

    with {:ok, service} <- Ash.get(scope.resources.service, service_id, Scope.opts(scope)),
         demand = Demand.for_service(scope, service, chosen),
         dates = SeriesStaff.load(scope, demand, starts),
         [schedule] <- scope |> SeriesStaff.choose(demand, dates) |> Demand.staff() do
      schedule.id
    else
      # Booking the first date explains what is wrong.
      _none -> Changeset.get_argument(changeset, :staff_id)
    end
  end

  defp book_one(changeset, series, starts_at, staff_id, scope) do
    scope.resources.appointment
    |> Changeset.for_create(
      :book_in_series,
      %{
        series_id: series.id,
        service_id: Changeset.get_argument(changeset, :service_id),
        schedule_id: Changeset.get_argument(changeset, :schedule_id),
        staff_id: staff_id,
        client_id: Changeset.get_argument(changeset, :client_id),
        starts_at: starts_at
      },
      Scope.opts(scope)
    )
    |> Ash.create()
  end
end
