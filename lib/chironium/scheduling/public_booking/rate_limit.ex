defmodule Chironium.Scheduling.PublicBooking.RateLimit do
  @moduledoc "Limits booking attempts per IP address and per email address."

  @defaults [scale_ms: 60_000, booking_limit: 10, booking_email_limit: 10]

  @doc "Counts one booking against its client and email address, and says whether it may go ahead."
  @spec allowed?(String.t() | nil, String.t()) :: boolean()
  def allowed?(client_ip, email) do
    config = Keyword.merge(@defaults, Application.get_env(:chironium, __MODULE__, []))
    email = email |> String.trim() |> String.downcase()

    allowed?({:booking, client_ip}, config[:scale_ms], config[:booking_limit]) and
      allowed?({:booking_email, email}, :timer.hours(1), config[:booking_email_limit])
  end

  defp allowed?(key, scale_ms, limit),
    do: match?({:allow, _count}, Chironium.RateLimit.hit(key, scale_ms, limit))
end
