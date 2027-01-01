defmodule AshBookings.Changes.Book do
  @moduledoc """
  Books an appointment: takes the time, and gives the client a place.

  `audience: :client` applies the service's rules for online booking, while
  `:staff` skips the notice and horizon. `announce?: false` leaves the
  announcement to the series that creates the appointment.
  """

  use Ash.Resource.Change

  alias Ash.Changeset
  alias AshBookings.Booking
  alias AshBookings.Demand
  alias AshBookings.Error
  alias AshBookings.FreeTimes
  alias AshBookings.Listener
  alias AshBookings.LocalTime
  alias AshBookings.Rules
  alias AshBookings.Scope

  @impl true
  def change(changeset, opts, context) do
    scope = Scope.new(changeset.resource, context)
    audience = Keyword.get(opts, :audience, :staff)
    announce? = Keyword.get(opts, :announce?, true)

    changeset
    |> Changeset.before_action(&reserve(&1, scope, audience))
    |> Changeset.after_action(&record(&1, &2, scope, announce?))
  end

  defp reserve(changeset, scope, audience) do
    request_id = Changeset.get_attribute(changeset, :request_id)
    starts_at = Changeset.get_argument(changeset, :starts_at)

    book = fn ->
      with {:ok, service} <- service(changeset, scope),
           :ok <- check_client(changeset, service, audience),
           chosen = [argument(changeset, :schedule_id), argument(changeset, :staff_id)],
           demand = Demand.for_service(scope, service, chosen, audience),
           :ok <- check_offered(scope, service, demand, starts_at, audience),
           {:ok, schedules} <- Booking.reserve(scope, demand, starts_at) do
        {:ok, service, demand, schedules}
      end
    end

    case Booking.once(scope, changeset.resource, request_id, book) do
      {:ok, service, demand, schedules} ->
        changeset
        |> Changeset.force_change_attributes(
          Map.take(service, changeset.resource.__ash_bookings__().keep)
        )
        |> Changeset.force_change_attributes(%{
          service_id: service.id,
          starts_at: starts_at,
          ends_at: Demand.ends_at(demand, starts_at),
          places: service.places
        })
        |> Changeset.put_context(:ash_bookings, %{demand: demand, schedules: schedules})

      {:replayed, existing} ->
        Changeset.set_result(changeset, {:ok, existing})

      {:error, error} ->
        Changeset.add_error(changeset, error)
    end
  end

  defp record(changeset, appointment, scope, announce?) do
    case changeset.context[:ash_bookings] do
      %{demand: demand, schedules: schedules} ->
        with :ok <- Booking.allocate(scope, appointment, demand, schedules),
             {:ok, attendees} <- add_client(scope, appointment, argument(changeset, :client_id)),
             :ok <- if(announce?, do: announce(appointment, attendees, scope), else: :ok) do
          {:ok, appointment}
        end

      # The same request was already booked, so there is nothing left to do.
      nil ->
        {:ok, appointment}
    end
  end

  defp announce(appointment, attendees, scope),
    do: Listener.announce(:booked, [appointment], attendees, scope)

  defp service(changeset, scope) do
    case Ash.get(scope.resources.service, argument(changeset, :service_id), Scope.opts(scope)) do
      {:ok, service} -> {:ok, service}
      {:error, _not_found} -> {:error, Error.exception(code: :not_bookable)}
    end
  end

  defp check_client(_changeset, %{staff_only: true}, :client),
    do: {:error, Error.exception(code: :staff_only)}

  # Staff schedule group sessions; clients only join them.
  defp check_client(_changeset, %{places: places}, :client) when places > 1,
    do: {:error, Error.exception(code: :not_offered)}

  defp check_client(changeset, %{places: 1}, _audience) do
    if argument(changeset, :client_id),
      do: :ok,
      else: {:error, Error.exception(code: :client_required)}
  end

  defp check_client(_changeset, _service, _audience), do: :ok

  defp check_offered(_scope, _service, _demand, _starts_at, :staff), do: :ok

  # Whether the time is still free is checked under a lock afterwards, so a time
  # that was just taken gets its own error.
  defp check_offered(scope, service, demand, starts_at, :client) do
    day = LocalTime.to_date(starts_at, scope.time_zone)

    if Rules.within?(starts_at, Rules.client_window(scope, service)) and
         FreeTimes.on_grid?(scope, demand, starts_at, day),
       do: :ok,
       else: {:error, Error.exception(code: :not_offered, starts_at: starts_at)}
  end

  defp add_client(_scope, _appointment, nil), do: {:ok, []}

  defp add_client(scope, appointment, client_id) do
    scope.resources.attendee
    |> Changeset.for_create(
      :create,
      %{:appointment_id => appointment.id, client_key(scope) => client_id},
      Scope.opts(scope)
    )
    |> Ash.create()
    |> case do
      {:ok, attendee} -> {:ok, [attendee]}
      {:error, error} -> {:error, error}
    end
  end

  defp client_key(scope), do: scope.resources.attendee.__ash_bookings__().client_attribute

  defp argument(changeset, name), do: Changeset.get_argument(changeset, name)
end
