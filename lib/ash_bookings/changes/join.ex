defmodule AshBookings.Changes.Join do
  @moduledoc """
  Gives a client a place in a session. The appointment is locked while its
  clients are counted, so a session can't be overfilled.
  """

  use Ash.Resource.Change

  alias Ash.Changeset
  alias AshBookings.Booking
  alias AshBookings.Error
  alias AshBookings.Listener
  alias AshBookings.Rules
  alias AshBookings.Scope
  alias AshBookings.Sessions

  @impl true
  def change(changeset, opts, context) do
    scope = Scope.from_related(changeset.resource, context)
    audience = Keyword.get(opts, :audience, :staff)

    changeset
    |> Changeset.before_action(&take_place(&1, scope, audience))
    |> Changeset.after_action(&announce(&1, &2, scope))
  end

  defp take_place(changeset, scope, audience) do
    request_id = Changeset.get_attribute(changeset, :request_id)
    appointment_id = Changeset.get_argument(changeset, :appointment_id)
    client_id = Changeset.get_argument(changeset, :client_id)

    join = fn ->
      with {:ok, appointment} <- lock(scope, appointment_id, audience),
           :ok <- check_online(scope, appointment, audience),
           attendees = Booking.attendees(scope, [appointment]),
           :ok <- check_room(appointment, attendees) do
        existing(attendees, client_id, scope, audience)
      end
    end

    case Booking.once(scope, changeset.resource, request_id, join) do
      :ok ->
        changeset
        |> Changeset.force_change_attributes(%{
          :appointment_id => appointment_id,
          client_key(scope) => client_id
        })
        |> Changeset.put_context(:ash_bookings_joined?, true)

      {:replayed, attendee} ->
        Changeset.set_result(changeset, {:ok, attendee})

      {:error, error} ->
        Changeset.add_error(changeset, error)
    end
  end

  # Staff can still add someone who walks into a session that has started.
  defp lock(scope, appointment_id, audience) do
    case Booking.lock(scope, scope.resources.appointment, appointment_id) do
      %{status: :booked} = appointment -> {:ok, appointment}
      %{status: :fulfilled} = appointment when audience == :staff -> {:ok, appointment}
      _closed -> {:error, Error.exception(code: :not_open)}
    end
  end

  defp check_online(_scope, _appointment, :staff), do: :ok

  defp check_online(scope, appointment, :client) do
    service = Ash.load!(appointment, :service, Scope.opts(scope)).service

    cond do
      service.staff_only ->
        {:error, Error.exception(code: :staff_only)}

      appointment.places == 1 or
          not Rules.within?(appointment.starts_at, Rules.client_window(scope, service)) ->
        {:error, Error.exception(code: :not_offered)}

      Sessions.going_ahead([appointment], scope) == [] ->
        {:error, Error.exception(code: :not_offered)}

      true ->
        :ok
    end
  end

  defp check_room(appointment, attendees) do
    if length(attendees) < appointment.places,
      do: :ok,
      else: {:error, Error.exception(code: :session_full)}
  end

  # Online, a client who already has a place gets it back as if it were new, so
  # the answer never reveals who is a client.
  defp existing(attendees, client_id, scope, audience) do
    case {Enum.find(attendees, &(Map.fetch!(&1, client_key(scope)) == client_id)), audience} do
      {nil, _audience} -> :ok
      {attendee, :client} -> {:replayed, attendee}
      {_attendee, :staff} -> {:error, Error.exception(code: :already_booked)}
    end
  end

  defp announce(%{context: %{ash_bookings_joined?: true}} = changeset, attendee, scope) do
    appointment_id = Changeset.get_argument(changeset, :appointment_id)
    appointment = Ash.get!(scope.resources.appointment, appointment_id, Scope.opts(scope))

    with :ok <- Listener.announce(:booked, [appointment], [attendee], scope),
         do: {:ok, attendee}
  end

  defp announce(_changeset, attendee, _scope), do: {:ok, attendee}

  defp client_key(scope), do: scope.resources.attendee.__ash_bookings__().client_attribute
end
