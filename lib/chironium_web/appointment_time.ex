defmodule ChironiumWeb.AppointmentTime do
  @moduledoc """
  Writes an appointment's start for clients, in the organization's language and
  local time. The time zone is named, for clients who are elsewhere.
  """

  def format(%DateTime{} = starts_at, %{preferred_locale: locale, timezone: timezone}) do
    local = DateTime.shift_zone!(starts_at, timezone)
    date = Chironium.Cldr.Date.to_string!(DateTime.to_date(local), format: :full, locale: locale)
    "#{date}, #{Calendar.strftime(local, "%H:%M")} (#{timezone})"
  end
end
