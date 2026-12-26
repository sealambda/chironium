defmodule Chironium.Scheduling.PublicBooking.Actions do
  @moduledoc "Runs the actions of the public booking page."

  defmodule Page do
    @moduledoc false
    use Ash.Resource.Actions.Implementation

    alias Chironium.Health.QuestionnaireRequests
    alias Chironium.Scheduling.PublicBooking.Catalog

    @impl true
    def run(%{arguments: arguments}, _opts, _context) do
      with {:ok, organization, scope} <- Catalog.open(arguments.organization) do
        {:ok,
         %{
           organization_name: organization.name,
           timezone: organization.timezone,
           services: scope |> Catalog.services() |> Enum.map(&service/1)
         }}
      end
    end

    defp service(service) do
      %{
        id: service.id,
        name: service.name,
        duration_minutes: service.duration_minutes,
        horizon_days: service.horizon_days,
        cancellation_notice_minutes: service.cancellation_notice_minutes,
        group: service.places > 1,
        online: service.online,
        practitioners:
          for(
            %{practitioner: %{} = practitioner} = schedule <- service.schedules,
            name = QuestionnaireRequests.display_name(practitioner.name),
            do: %{schedule_id: schedule.id, name: name}
          )
          |> Enum.sort_by(& &1.name)
      }
    end
  end

  defmodule FreeTimes do
    @moduledoc false
    use Ash.Resource.Actions.Implementation

    alias Chironium.Scheduling.PublicBooking.Catalog

    @impl true
    def run(%{arguments: arguments}, _opts, _context) do
      with {:ok, _organization, scope} <- Catalog.open(arguments.organization),
           {:ok, service} <- Catalog.fetch_service(scope, arguments.service_id) do
        {:ok,
         scope
         |> Scheduling.client_free_times(
           service,
           arguments[:schedule_id],
           arguments.from,
           arguments.to
         )
         |> Enum.map(&Map.take(&1, [:starts_at, :ends_at]))}
      end
    end
  end

  defmodule Sessions do
    @moduledoc false
    use Ash.Resource.Actions.Implementation

    alias Chironium.Scheduling.PublicBooking.Catalog

    @impl true
    def run(%{arguments: arguments}, _opts, _context) do
      with {:ok, _organization, scope} <- Catalog.open(arguments.organization),
           {:ok, service} <- Catalog.fetch_service(scope, arguments.service_id) do
        {:ok,
         scope
         |> Scheduling.open_sessions(service)
         |> Ash.load!([allocations: [schedule: :practitioner]], Scheduling.Scope.opts(scope))
         |> Enum.filter(&Catalog.with_schedule?(&1, arguments[:schedule_id]))
         |> Enum.map(fn session ->
           %{
             id: session.id,
             starts_at: session.starts_at,
             ends_at: session.ends_at,
             places_left: session.places_left,
             online: session.online,
             practitioner_name: Catalog.practitioner_name(session)
           }
         end)}
      end
    end
  end

  defmodule Book do
    @moduledoc false
    use Ash.Resource.Actions.Implementation

    require Ash.Query

    alias Chironium.Notifications
    alias Chironium.Scheduling.Appointment
    alias Chironium.Scheduling.Attendee
    alias Chironium.Scheduling.PublicBooking.Catalog
    alias Chironium.Scheduling.PublicBooking.Clients

    @impl true
    def run(%{arguments: arguments}, _opts, context) do
      with {:ok, _organization, scope} <- Catalog.open(arguments.organization),
           :ok <- check_rate(arguments.email, context),
           {:ok, patient} <- Clients.find_or_create(arguments, scope.tenant),
           opts = Scheduling.Scope.opts(scope),
           {:ok, appointment, attendee} <- book(arguments, patient, opts),
           :ok <- keep_details(attendee, patient, arguments.email, opts),
           do: {:ok, confirmation(appointment, scope)}
    end

    defp check_rate(email, context) do
      if ChironiumWeb.Plugs.PortalRateLimit.booking_allowed?(
           context.source_context[:client_ip],
           email
         ),
         do: :ok,
         else: {:error, Chironium.Scheduling.PublicBooking.RateLimited.exception([])}
    end

    defp book(%{session_id: session_id} = arguments, patient, opts) when is_binary(session_id) do
      with {:ok, attendee} <-
             create(Attendee, :join_online, opts, %{
               appointment_id: session_id,
               client_id: patient.id,
               request_id: arguments.request_id
             }),
           :ok <- check_kept(attendee),
           do: {:ok, Ash.get!(Appointment, attendee.appointment_id, opts), attendee}
    end

    defp book(%{service_id: service_id, starts_at: starts_at} = arguments, patient, opts)
         when is_binary(service_id) and not is_nil(starts_at) do
      with {:ok, appointment} <-
             create(Appointment, :book_online, opts, %{
               service_id: service_id,
               schedule_id: arguments[:schedule_id],
               starts_at: starts_at,
               client_id: patient.id,
               request_id: arguments.request_id
             }),
           attendee = only_attendee(appointment, opts),
           :ok <- check_kept(attendee),
           do: {:ok, appointment, attendee}
    end

    defp book(_arguments, _patient, _opts),
      do: {:error, Scheduling.Error.exception(code: :not_bookable)}

    defp create(resource, action, opts, params),
      do: resource |> Ash.Changeset.for_create(action, params, opts) |> Ash.create()

    # A repeated request can arrive after its appointment was cancelled.
    defp check_kept(%{status: :cancelled}),
      do: {:error, Scheduling.Error.exception(code: :not_open)}

    defp check_kept(_attendee), do: :ok

    defp only_attendee(appointment, opts) do
      Attendee
      |> Ash.Query.filter(appointment_id == ^appointment.id)
      |> Ash.read_one!(opts)
    end

    # After a lost response, the visitor may correct their details and send the same
    # request again. The place they already have is then for the corrected client.
    defp keep_details(
           %{status: :booked, patient_id: id} = attendee,
           %{id: patient_id},
           email,
           opts
         )
         when id != patient_id do
      with {:ok, attendee} <- update(attendee, :transfer, %{client_id: patient_id}, opts),
           do: keep_details(attendee, %{id: attendee.patient_id}, email, opts)
    end

    # The corrected client already had a place, so the extra one was freed.
    defp keep_details(%{status: :cancelled}, _patient, _email, _opts), do: :ok

    defp keep_details(%{patient_id: id} = attendee, %{id: id}, email, opts),
      do: keep_email(attendee, email, opts)

    defp keep_details(_closed, _patient, _email, _opts), do: :ok

    # The page names the typed address, but a patient can have others.
    defp keep_email(attendee, email, opts) do
      with {:ok, _attendee} <-
             update(attendee, :set_contact_email, %{contact_email: String.trim(email)}, opts),
           do: :ok
    end

    defp update(record, action, params, opts),
      do: record |> Ash.Changeset.for_update(action, params, opts) |> Ash.update()

    defp confirmation(appointment, scope) do
      appointment =
        Ash.load!(
          appointment,
          [allocations: [schedule: :practitioner]],
          Scheduling.Scope.opts(scope)
        )

      %{
        starts_at: appointment.starts_at,
        ends_at: appointment.ends_at,
        practitioner_name: Catalog.practitioner_name(appointment),
        online: appointment.online,
        email_sent: Notifications.email_enabled?()
      }
    end
  end
end
