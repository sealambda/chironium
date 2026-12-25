defmodule Chironium.Workers.NotificationEmailWorker do
  @moduledoc """
  Oban worker that builds and delivers email notifications.
  """

  use Oban.Worker, queue: :notifications
  use Gettext, backend: ChironiumWeb.Gettext

  require Ash.Query

  alias Chironium.Accounts.GuestAccess
  alias Chironium.Accounts.Invitation
  alias Chironium.Health.QuestionnaireRequests
  alias Chironium.Health.Task
  alias Chironium.Mailer
  alias Chironium.Mailer.Renderer
  alias Chironium.Notifications

  @fallback_locale "en"

  # Checked here as well as in `Notifications.send/2`: a job queued or retrying
  # from before email was turned off must not send.
  @impl true
  def perform(%Oban.Job{args: %{"type" => type, "params" => params}}) do
    if Notifications.email_enabled?(),
      do: deliver(type, params),
      else: {:cancel, "Email is off; skipped #{type}."}
  end

  defp deliver(type, params) do
    locale = params["locale"] || @fallback_locale

    email =
      Gettext.with_locale(ChironiumWeb.Gettext, locale, fn ->
        build_email(type, params)
      end)

    with %Swoosh.Email{} <- email,
         {:ok, _} <- Mailer.deliver(email) do
      :ok
    end
  end

  # The job holds IDs only: the sign-in token is minted here, so it never sits
  # in `oban_jobs`, and a retry can't send a link that was revoked meanwhile.
  defp build_email("questionnaire_requested", %{"guest_access_id" => id, "tenant" => tenant}) do
    with {:ok, access} <- Ash.get(GuestAccess, id, authorize?: false),
         :ok <- sendable(access),
         {:ok, task} <-
           Ash.get(Task, access.task_id,
             tenant: tenant,
             authorize?: false,
             load: [:requester_name, :organization_name, :focus_questionnaire]
           ),
         email when is_binary(email) <-
           QuestionnaireRequests.patient_email(access.principal_id, tenant),
         {:ok, url} <- GuestAccess.sign_in_url(access) do
      organization = organization(access.organization_id)
      locale = organization.preferred_locale

      Gettext.with_locale(ChironiumWeb.Gettext, locale, fn ->
        %{html: html, text: text} =
          Renderer.render(&ChironiumWeb.Emails.QuestionnaireRequestedEmail.render/1, %{
            requester_name: task.requester_name,
            organization_name: task.organization_name,
            questionnaire_title: task.focus_questionnaire && task.focus_questionnaire.title,
            message: task.description,
            expires_on: format_date(access.expires_at, locale, organization.timezone),
            url: url
          })

        subject =
          dgettext("emails", "%{organization} sent you a questionnaire",
            organization: task.organization_name
          )

        Swoosh.Email.new()
        |> Swoosh.Email.to(email)
        |> Swoosh.Email.from(Mailer.from())
        |> Swoosh.Email.subject(subject)
        |> Swoosh.Email.html_body(html)
        |> Swoosh.Email.text_body(text)
      end)
    else
      _ -> {:cancel, "Questionnaire link #{id} is no longer active or has no recipient."}
    end
  end

  # The job holds the invitation ID only: the code is read here, so it never sits
  # in `oban_jobs`, and a retry can't send a code that was revoked or renewed meanwhile.
  defp build_email("invitation_created", params) do
    invitation_id = params["invitation_id"]

    with true <- is_binary(invitation_id),
         {:ok, %Invitation{} = invitation} <-
           Invitation
           |> Ash.Query.filter(id == ^invitation_id and state == :pending and expires_at > now())
           |> Ash.Query.load(:accept_url)
           |> Ash.read_one(authorize?: false) do
      %{html: html, text: text} =
        Renderer.render(&ChironiumWeb.Emails.InvitationEmail.render/1, %{
          invited_by_name: params["invited_by_name"],
          organization_name: params["organization_name"],
          code: to_string(invitation.invite_code),
          accept_url: invitation.accept_url
        })

      subject =
        dgettext("emails", "You've been invited to %{organization}",
          organization: params["organization_name"]
        )

      Swoosh.Email.new()
      |> Swoosh.Email.to(params["email"])
      |> Swoosh.Email.from(Mailer.from())
      |> Swoosh.Email.subject(subject)
      |> Swoosh.Email.html_body(html)
      |> Swoosh.Email.text_body(text)
    else
      _ -> {:cancel, "Invitation #{inspect(invitation_id)} is no longer pending."}
    end
  end

  defp build_email("task_reminder", params) do
    %{html: html, text: text} =
      Renderer.render(&ChironiumWeb.Emails.TaskReminderEmail.render/1, %{
        recipient_name: params["recipient_name"],
        task_description: params["task_description"],
        task_priority: params["task_priority"],
        patient_name: params["patient_name"],
        task_url: params["task_url"]
      })

    subject =
      dgettext("emails", "Task reminder: %{description}", description: params["task_description"])

    Swoosh.Email.new()
    |> Swoosh.Email.to(params["email"])
    |> Swoosh.Email.from(Mailer.from())
    |> Swoosh.Email.subject(subject)
    |> Swoosh.Email.html_body(html)
    |> Swoosh.Email.text_body(text)
  end

  @appointment_emails %{
    "appointment_booked" => :booked,
    "appointment_moved" => :moved,
    "appointment_practitioner_changed" => :practitioner_changed,
    "appointment_cancelled" => :cancelled,
    "appointment_reminder" => :reminder
  }

  defp build_email(type, params) when is_map_key(@appointment_emails, type),
    do: Chironium.Scheduling.AppointmentMail.build(@appointment_emails[type], params)

  defp sendable(access) do
    if access.channel == :email and is_nil(access.claimed_at) and is_nil(access.revoked_at) and
         DateTime.after?(access.expires_at, DateTime.utc_now()),
       do: :ok,
       else: :inactive
  end

  defp organization(organization_id) do
    case Ash.get(Chironium.Accounts.Organization, organization_id, authorize?: false) do
      {:ok, organization} -> organization
      _ -> %{preferred_locale: @fallback_locale, timezone: "Etc/UTC"}
    end
  end

  defp format_date(datetime, locale, timezone) do
    date = datetime |> DateTime.shift_zone!(timezone) |> DateTime.to_date()

    case Chironium.Cldr.Date.to_string(date, format: :long, locale: locale) do
      {:ok, formatted} -> formatted
      {:error, _} -> Date.to_iso8601(date)
    end
  end
end
