defmodule ChironiumWeb.Emails.AppointmentEmail do
  @moduledoc """
  Tells a client that appointments were booked, moved or cancelled, or are
  coming up. It leaves out sensitive details, such as the service.
  """

  use Phoenix.Component
  use Gettext, backend: ChironiumWeb.Gettext

  import ChironiumWeb.Emails.Components

  attr :kind, :atom,
    required: true,
    values: [:booked, :moved, :practitioner_changed, :cancelled, :reminder]

  attr :new_practitioner, :boolean, default: false, doc: "Whether a moved one also has another"
  attr :organization_name, :string, required: true
  attr :appointments, :list, required: true, doc: "Maps with `time` and `cancel_url`"

  def render(assigns) do
    ~H"""
    <.email_layout>
      <h1 class="email-heading">{heading(@kind, length(@appointments))}</h1>
      <p class="email-text">{intro(@kind, length(@appointments), @organization_name)}</p>
      <table
        role="presentation"
        cellpadding="0"
        cellspacing="0"
        style="width: 100%; margin-bottom: 16px;"
      >
        <tr :for={appointment <- @appointments}>
          <td style="padding: 12px 16px; background-color: #f4f4f5; border-bottom: 1px solid #ffffff;">
            <p style="margin: 0; font-weight: 600; color: #18181b;">{appointment.time}</p>
            <p :if={appointment.cancel_url} style="margin: 4px 0 0; font-size: 14px;">
              <a href={appointment.cancel_url} style="color: #4f46e5;">
                {dgettext("emails", "Cancel this appointment")}
              </a>
            </p>
          </td>
        </tr>
      </table>
      <p :if={@new_practitioner} class="email-text">
        {dgettext("emails", "You will see a different practitioner.")}
      </p>
      <p :if={@kind != :cancelled} class="email-muted">
        {dgettext("emails", "The cancel link is private. Don't forward this email.")}
      </p>
    </.email_layout>
    """
  end

  def subject(:booked, count, organization),
    do:
      dngettext(
        "emails",
        "Your appointment at %{organization}",
        "Your %{count} appointments at %{organization}",
        count,
        organization: organization
      )

  def subject(:moved, count, organization),
    do:
      dngettext(
        "emails",
        "New time for your appointment at %{organization}",
        "New times for %{count} appointments at %{organization}",
        count,
        organization: organization
      )

  def subject(:practitioner_changed, count, organization),
    do:
      dngettext(
        "emails",
        "New practitioner for your appointment at %{organization}",
        "New practitioner for %{count} appointments at %{organization}",
        count,
        organization: organization
      )

  def subject(:cancelled, count, organization),
    do:
      dngettext(
        "emails",
        "Your appointment at %{organization} is cancelled",
        "%{count} appointments at %{organization} are cancelled",
        count,
        organization: organization
      )

  def subject(:reminder, _count, organization),
    do:
      dgettext("emails", "Reminder: your appointment at %{organization}",
        organization: organization
      )

  defp heading(:booked, count),
    do: dngettext("emails", "Your appointment is booked", "Your appointments are booked", count)

  defp heading(:moved, count),
    do:
      dngettext(
        "emails",
        "Your appointment has a new time",
        "Your appointments have new times",
        count
      )

  defp heading(:practitioner_changed, _count),
    do: dgettext("emails", "You will see a different practitioner")

  defp heading(:cancelled, count),
    do:
      dngettext(
        "emails",
        "Your appointment is cancelled",
        "Your appointments are cancelled",
        count
      )

  defp heading(:reminder, _count), do: dgettext("emails", "Your appointment is coming up")

  defp intro(:booked, _count, organization),
    do: dgettext("emails", "%{organization} expects you at:", organization: organization)

  defp intro(:moved, _count, organization),
    do: dgettext("emails", "%{organization} now expects you at:", organization: organization)

  defp intro(:practitioner_changed, _count, organization),
    do:
      dgettext("emails", "The time stays the same. %{organization} still expects you at:",
        organization: organization
      )

  defp intro(:cancelled, count, organization),
    do:
      dngettext(
        "emails",
        "This appointment at %{organization} will not take place:",
        "These appointments at %{organization} will not take place:",
        count,
        organization: organization
      )

  defp intro(:reminder, _count, organization),
    do: dgettext("emails", "%{organization} expects you at:", organization: organization)
end
