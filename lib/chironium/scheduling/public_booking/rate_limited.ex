defmodule Chironium.Scheduling.PublicBooking.RateLimited do
  @moduledoc "Too many bookings from one address, or for one email address."

  use Splode.Error, fields: [], class: :invalid

  @impl true
  def message(_error), do: "Too many bookings. Please wait a while and try again."
end
