defmodule Chironium.Scheduling.JoinLink do
  @moduledoc """
  The private link in a client's email that opens the video call of an online
  appointment.

  It looks up the video room when it is opened, so it stays right after another
  practitioner takes over or a room gets a new address.
  """

  alias Chironium.Scheduling.ClientLink

  @salt "join appointment"
  # Calls run late, and a dropped one can be joined again.
  @open_after_end_minutes 60

  def url(attendee_id, tenant), do: ClientLink.url("/booking/join", @salt, attendee_id, tenant)
  def fetch(token), do: ClientLink.fetch(@salt, token, appointment: :video_url)

  @doc "The video room as `{:open, url}`, or why there is none: `:cancelled`, `:past` or `:in_person`."
  def state(%{appointment: appointment} = attendee) do
    closes_at = DateTime.add(appointment.ends_at, @open_after_end_minutes, :minute)

    cond do
      :cancelled in [attendee.status, appointment.status] -> :cancelled
      DateTime.after?(DateTime.utc_now(), closes_at) -> :past
      appointment.video_url -> {:open, appointment.video_url}
      true -> :in_person
    end
  end
end
