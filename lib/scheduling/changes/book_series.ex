defmodule Scheduling.Changes.BookSeries do
  @moduledoc "Books every date of a series as a normal appointment, all at once or not at all."

  use Ash.Resource.Change

  alias Ash.Changeset
  alias Scheduling.Booking
  alias Scheduling.Listener
  alias Scheduling.Scope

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
      if changeset.context[:scheduling_replayed?],
        do: {:ok, series},
        else: book(changeset, series, scope)
    end)
  end

  defp replayed(changeset), do: Changeset.put_context(changeset, :scheduling_replayed?, true)

  defp book(changeset, series, scope) do
    changeset
    |> Changeset.get_argument(:starts_at)
    |> Enum.uniq()
    |> Enum.sort(DateTime)
    |> Enum.reduce_while({:ok, []}, fn starts_at, {:ok, booked} ->
      case book_one(changeset, series, starts_at, scope) do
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

  defp book_one(changeset, series, starts_at, scope) do
    scope.resources.appointment
    |> Changeset.for_create(
      :book_in_series,
      %{
        series_id: series.id,
        service_id: Changeset.get_argument(changeset, :service_id),
        schedule_id: Changeset.get_argument(changeset, :schedule_id),
        client_id: Changeset.get_argument(changeset, :client_id),
        starts_at: starts_at
      },
      Scope.opts(scope)
    )
    |> Ash.create()
  end
end
