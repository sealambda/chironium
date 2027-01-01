defmodule AshBookings.Error do
  @moduledoc """
  A booking rule that refused a request. `code` identifies the rule, so an
  interface can explain it in the user's language.
  """

  use Splode.Error, fields: [:code, :starts_at], class: :invalid

  @messages %{
    taken: "This time was just taken.",
    closed: "This time falls in a closure.",
    outside_hours: "This time is outside working hours.",
    in_the_past: "This time has already passed.",
    not_offered: "This time is not offered for online booking.",
    not_bookable: "This service cannot be booked right now.",
    staff_only: "Only staff can book this service.",
    client_required: "Choose a client for this appointment.",
    session_full: "This session is full.",
    already_booked: "This client already has a place in this session.",
    changed: "Someone else changed this appointment. Reload it and try again.",
    not_open: "This appointment is already cancelled or completed.",
    no_show: "A client is marked as a no-show. Undo that before cancelling.",
    too_late_to_cancel: "It is too late to cancel this appointment online."
  }

  @doc "Every rule's code."
  def codes, do: Map.keys(@messages)

  @impl true
  def message(%{code: code}), do: Map.fetch!(@messages, code)
end
