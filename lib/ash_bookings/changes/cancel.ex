defmodule AshBookings.Changes.Cancel do
  @moduledoc """
  Cancels an appointment for everyone and frees its time. With `scope: :later`,
  the later ones of its series are cancelled too.
  """

  use Ash.Resource.Change

  alias Ash.Changeset
  alias AshBookings.Booking
  alias AshBookings.Error
  alias AshBookings.Listener
  alias AshBookings.Scope

  @impl true
  def change(changeset, _opts, context) do
    scope = Scope.new(changeset.resource, context)

    changeset
    |> Changeset.before_action(&check(&1, scope))
    |> Changeset.after_action(&cancel(&1, &2, scope))
  end

  defp check(changeset, scope) do
    with {:ok, appointment, later} <- Booking.lock_for_change(scope, changeset),
         :ok <- check_no_shows(scope, [appointment | later]) do
      changeset
      |> Changeset.force_change_attributes(%{
        status: :cancelled,
        version: appointment.version + 1
      })
      |> Changeset.put_context(:ash_bookings, %{later: later})
    else
      {:error, error} -> Changeset.add_error(changeset, error)
    end
  end

  # Cancelling would erase the record that a client didn't come.
  defp check_no_shows(scope, appointments) do
    if scope |> Booking.attendees(appointments) |> Enum.any?(&(&1.status == :no_show)),
      do: {:error, Error.exception(code: :no_show)},
      else: :ok
  end

  defp cancel(changeset, appointment, scope) do
    later =
      Enum.map(changeset.context.ash_bookings.later, &Booking.update!(scope, &1, :mark_cancelled))

    appointments = [appointment | later]

    with {:ok, attendees} <- Booking.cancel(scope, appointments),
         :ok <- Listener.announce(:cancelled, appointments, attendees, scope),
         do: {:ok, appointment}
  end
end
