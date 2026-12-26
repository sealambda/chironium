defmodule Scheduling.Changes.Leave do
  @moduledoc """
  Cancels one client's place. An individual appointment is cancelled with it,
  while a group session stays for the others.

  `audience: :client` enforces the service's cancellation deadline.
  """

  use Ash.Resource.Change

  alias Ash.Changeset
  alias Scheduling.Booking
  alias Scheduling.Error
  alias Scheduling.Listener
  alias Scheduling.Rules
  alias Scheduling.Scope

  @impl true
  def change(changeset, opts, context) do
    scope = Scope.from_related(changeset.resource, context)
    audience = Keyword.get(opts, :audience, :staff)

    changeset
    |> Changeset.before_action(&check(&1, scope, audience))
    |> Changeset.after_action(&leave(&1, &2, scope))
  end

  defp check(changeset, scope, audience) do
    appointment =
      Booking.lock(scope, scope.resources.appointment, changeset.data.appointment_id)

    attendee = Booking.lock(scope, changeset.resource, changeset.data.id)
    version = Changeset.get_argument(changeset, :version)

    with :ok <- check_version(attendee, version),
         :ok <- check_open(appointment, attendee),
         :ok <- check_deadline(scope, appointment, audience) do
      changeset
      |> Changeset.force_change_attributes(%{status: :cancelled, version: attendee.version + 1})
      |> Changeset.put_context(:scheduling, %{appointment: appointment})
    else
      {:error, error} -> Changeset.add_error(changeset, error)
    end
  end

  defp check_version(attendee, version) do
    if is_nil(version) or attendee.version == version,
      do: :ok,
      else: {:error, Error.exception(code: :changed)}
  end

  defp check_open(%{status: status}, %{status: :booked}) when status != :cancelled, do: :ok
  defp check_open(_appointment, _attendee), do: {:error, Error.exception(code: :not_open)}

  defp check_deadline(_scope, _appointment, :staff), do: :ok

  defp check_deadline(scope, appointment, :client) do
    service = Ash.load!(appointment, :service, Scope.opts(scope)).service
    Rules.check_cancellation(appointment, service, scope.now)
  end

  defp leave(changeset, attendee, scope) do
    appointment = changeset.context.scheduling.appointment

    if appointment.places == 1 do
      Booking.release(scope, [appointment])
      Booking.update!(scope, appointment, :mark_cancelled)
    end

    with :ok <- Listener.announce(:cancelled, [appointment], [attendee], scope),
         do: {:ok, attendee}
  end
end
