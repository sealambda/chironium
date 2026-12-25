defmodule Scheduling.Changes.Cancel do
  @moduledoc """
  Cancels an appointment for everyone and frees its time. With `scope: :later`,
  the later ones of its series are cancelled too.
  """

  use Ash.Resource.Change

  alias Ash.Changeset
  alias Scheduling.Booking
  alias Scheduling.Error
  alias Scheduling.Listener
  alias Scheduling.Scope

  @impl true
  def change(changeset, _opts, context) do
    scope = Scope.new(changeset.resource, context)

    changeset
    |> Changeset.before_action(&check(&1, scope))
    |> Changeset.after_action(&cancel(&1, &2, scope))
  end

  defp check(changeset, scope) do
    version = Changeset.get_argument(changeset, :version)

    with {:ok, appointment} <- Booking.lock_open(scope, changeset.data.id, version),
         later = later(changeset, scope, appointment),
         :ok <- check_no_shows(scope, [appointment | later]) do
      changeset
      |> Changeset.force_change_attributes(%{
        status: :cancelled,
        version: appointment.version + 1
      })
      |> Changeset.put_context(:scheduling, %{later: later})
    else
      {:error, error} -> Changeset.add_error(changeset, error)
    end
  end

  defp later(changeset, scope, appointment) do
    if Changeset.get_argument(changeset, :scope) == :later,
      do: Booking.lock_later(scope, appointment),
      else: []
  end

  # Cancelling would erase the record that a client didn't come.
  defp check_no_shows(scope, appointments) do
    if scope |> Booking.attendees(appointments) |> Enum.any?(&(&1.status == :no_show)),
      do: {:error, Error.exception(code: :no_show)},
      else: :ok
  end

  defp cancel(changeset, appointment, scope) do
    later =
      Enum.map(changeset.context.scheduling.later, &Booking.update!(scope, &1, :mark_cancelled))

    appointments = [appointment | later]

    with {:ok, attendees} <- Booking.cancel(scope, appointments),
         :ok <- Listener.announce(:cancelled, appointments, attendees, scope),
         do: {:ok, appointment}
  end
end
