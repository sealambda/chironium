defmodule AshBookings.Changes.Mark do
  @moduledoc """
  Records whether a client arrived. The appointment is fulfilled as soon as one
  client has arrived, and booked again if that is undone.
  """

  use Ash.Resource.Change

  alias Ash.Changeset
  alias AshBookings.Booking
  alias AshBookings.Error
  alias AshBookings.Scope

  @impl true
  def change(changeset, _opts, context) do
    scope = Scope.from_related(changeset.resource, context)

    changeset
    |> Changeset.before_action(&check(&1, scope))
    |> Changeset.after_action(fn _changeset, attendee ->
      update_appointment(scope, attendee)
      {:ok, attendee}
    end)
  end

  defp check(changeset, scope) do
    Booking.lock(scope, scope.resources.appointment, changeset.data.appointment_id)
    attendee = Booking.lock(scope, changeset.resource, changeset.data.id)

    cond do
      attendee.version != Changeset.get_argument(changeset, :version) ->
        Changeset.add_error(changeset, Error.exception(code: :changed))

      attendee.status == :cancelled ->
        Changeset.add_error(changeset, Error.exception(code: :not_open))

      true ->
        Changeset.force_change_attributes(changeset, %{
          status: Changeset.get_argument(changeset, :status),
          version: attendee.version + 1
        })
    end
  end

  defp update_appointment(scope, attendee) do
    appointment =
      Ash.get!(scope.resources.appointment, attendee.appointment_id, Scope.opts(scope))

    arrived? = scope |> Booking.attendees([appointment]) |> Enum.any?(&(&1.status == :arrived))
    status = if arrived?, do: :fulfilled, else: :booked

    if appointment.status != status,
      do: Booking.update!(scope, appointment, :set_status, %{status: status})
  end
end
