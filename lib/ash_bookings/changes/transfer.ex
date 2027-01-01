defmodule AshBookings.Changes.Transfer do
  @moduledoc """
  Gives a client's place to another client, and announces it as a new booking.

  If the other client already has a place, this one is freed without a word: an
  error would reveal who has a place.
  """

  use Ash.Resource.Change

  alias Ash.Changeset
  alias AshBookings.Booking
  alias AshBookings.Error
  alias AshBookings.Listener
  alias AshBookings.Scope

  @impl true
  def change(changeset, _opts, context) do
    scope = Scope.from_related(changeset.resource, context)
    client_key = changeset.resource.__ash_bookings__().client_attribute

    changeset
    |> Changeset.before_action(&transfer(&1, scope, client_key))
    |> Changeset.after_action(fn _changeset, attendee -> announce(attendee, scope) end)
  end

  defp transfer(changeset, scope, client_key) do
    appointment =
      Booking.lock(scope, scope.resources.appointment, changeset.data.appointment_id)

    attendee = Booking.lock(scope, changeset.resource, changeset.data.id)
    client_id = Changeset.get_argument(changeset, :client_id)
    clients = scope |> Booking.attendees([appointment]) |> Enum.map(&Map.fetch!(&1, client_key))

    cond do
      attendee.status != :booked ->
        Changeset.add_error(changeset, Error.exception(code: :not_open))

      client_id in clients ->
        Changeset.force_change_attributes(changeset, %{
          status: :cancelled,
          # Sending the request once more finds the place the client already had.
          request_id: nil,
          version: attendee.version + 1
        })

      true ->
        Changeset.force_change_attributes(changeset, %{
          client_key => client_id,
          version: attendee.version + 1
        })
    end
  end

  defp announce(%{status: :cancelled} = attendee, _scope), do: {:ok, attendee}

  defp announce(attendee, scope) do
    appointment =
      Ash.get!(scope.resources.appointment, attendee.appointment_id, Scope.opts(scope))

    with :ok <- Listener.announce(:booked, [appointment], [attendee], scope),
         do: {:ok, attendee}
  end
end
