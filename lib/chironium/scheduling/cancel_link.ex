defmodule Chironium.Scheduling.CancelLink do
  @moduledoc """
  The private link in a client's email that cancels one appointment.

  It opens a page with a confirm button, because email scanners open links
  automatically.
  """

  alias Chironium.Scheduling.ClientLink

  @salt "cancel appointment"

  def url(attendee, tenant), do: ClientLink.url("/booking/cancel", @salt, attendee, tenant)
  def fetch(token), do: ClientLink.fetch(@salt, token, appointment: :service)

  @doc "Whether the place can be cancelled now: `:open`, `:closed` or `:too_late`."
  def state(%{appointment: appointment} = attendee) do
    now = DateTime.utc_now()

    cond do
      attendee.status != :booked or appointment.status == :cancelled -> :closed
      AshBookings.Rules.check_cancellation(appointment, appointment.service, now) == :ok -> :open
      true -> :too_late
    end
  end

  def cancel(attendee) do
    attendee
    |> Ash.Changeset.for_update(:cancel_online, %{version: attendee.version},
      tenant: attendee.__metadata__.tenant,
      authorize?: false
    )
    |> Ash.update()
  end
end
