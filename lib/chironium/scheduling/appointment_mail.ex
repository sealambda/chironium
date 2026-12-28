defmodule Chironium.Scheduling.AppointmentMail do
  @moduledoc """
  Builds the emails about a client's appointments when a job runs, so they
  always tell the current state.
  """

  require Ash.Query

  alias Chironium.Accounts.Authorization
  alias Chironium.Accounts.Organization
  alias Chironium.Health.PatientContact
  alias Chironium.Mailer
  alias Chironium.Mailer.Renderer
  alias Chironium.Scheduling.Attendee
  alias Chironium.Scheduling.CancelLink
  alias Chironium.Scheduling.JoinLink
  alias Chironium.Scheduling.Switch
  alias ChironiumWeb.AppointmentTime
  alias ChironiumWeb.Emails.AppointmentEmail

  @doc "Returns the email, or `{:cancel, reason}` when it is no longer needed."
  def build(kind, %{"attendee_ids" => ids, "tenant" => tenant} = params) do
    with true <- Switch.enabled?(tenant),
         [first | _] = attendees <- attendees(kind, ids, tenant, params),
         email when is_binary(email) <-
           PatientContact.email(first.patient_id, tenant, first.contact_email) do
      {:ok, organization_id} = Authorization.organization_id_from_tenant(tenant)
      organization = Ash.get!(Organization, organization_id, authorize?: false)

      Gettext.with_locale(ChironiumWeb.Gettext, organization.preferred_locale, fn ->
        compose(
          kind,
          email,
          organization,
          attendees,
          tenant,
          Map.get(params, "previous_starts", %{})
        )
      end)
    else
      _ -> {:cancel, "The #{kind} email for places #{inspect(ids)} is no longer needed."}
    end
  end

  defp attendees(kind, ids, tenant, params) do
    Attendee
    |> Ash.Query.filter(id in ^ids)
    |> Ash.Query.load(appointment: :video_url)
    |> Ash.read!(tenant: tenant, authorize?: false)
    |> Enum.filter(&current?(kind, &1, params))
    |> Enum.sort_by(& &1.appointment.starts_at, DateTime)
  end

  defp current?(:cancelled, attendee, _params),
    do: attendee.status == :cancelled and upcoming?(attendee)

  # A moved appointment has a new job for its new time.
  defp current?(:reminder, attendee, %{"starts_at" => starts_at}),
    do:
      attendee.status == :booked and upcoming?(attendee) and
        DateTime.to_iso8601(attendee.appointment.starts_at) == starts_at

  defp current?(_kind, attendee, _params),
    do: attendee.status == :booked and upcoming?(attendee)

  defp upcoming?(attendee),
    do: DateTime.after?(attendee.appointment.starts_at, DateTime.utc_now())

  defp previous_time(iso, organization) when is_binary(iso) do
    {:ok, old, _} = DateTime.from_iso8601(iso)
    AppointmentTime.format(old, organization)
  end

  defp previous_time(_, _), do: nil

  defp short_start(start, organization) do
    local = DateTime.shift_zone!(start, organization.timezone)

    date =
      Chironium.Cldr.Date.to_string!(DateTime.to_date(local),
        format: :medium,
        locale: organization.preferred_locale
      )

    "#{date}, #{Calendar.strftime(local, "%H:%M")}"
  end

  defp compose(kind, email, organization, attendees, tenant, previous) do
    appointments =
      Enum.map(attendees, fn attendee ->
        %{
          local_start: short_start(attendee.appointment.starts_at, organization),
          previous: previous_time(previous[attendee.appointment_id], organization),
          finish:
            attendee.appointment.ends_at
            |> DateTime.shift_zone!(organization.timezone)
            |> Calendar.strftime("%H:%M"),
          time: AppointmentTime.format(attendee.appointment.starts_at, organization),
          cancel_url: if(kind != :cancelled, do: CancelLink.url(attendee, tenant)),
          # Someone who left a session is told about it while the session goes ahead.
          join_url:
            if(kind != :cancelled and attendee.appointment.video_url,
              do: JoinLink.url(attendee, tenant)
            )
        }
      end)

    %{html: html, text: text} =
      Renderer.render(&AppointmentEmail.render/1, %{
        kind: kind,
        organization_name: organization.name,
        appointments: appointments
      })

    Swoosh.Email.new()
    |> Swoosh.Email.to(email)
    |> Swoosh.Email.from(Mailer.from())
    |> Swoosh.Email.subject(
      AppointmentEmail.subject(kind, length(appointments), organization.name)
    )
    |> Swoosh.Email.html_body(html)
    |> Swoosh.Email.text_body(text)
  end
end
