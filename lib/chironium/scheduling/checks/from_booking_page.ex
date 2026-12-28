defmodule Chironium.Scheduling.Checks.FromBookingPage do
  @moduledoc """
  Passes for requests to the booking page's own address, which limits how many
  one visitor can send. `ChironiumWeb.Plugs.SetClientIp` marks them.
  """

  use Ash.Policy.SimpleCheck

  @impl true
  def describe(_opts), do: "the request came through the booking page"

  @impl true
  def match?(_actor, %{subject: %{context: %{client_ip: ip}}}, _opts) when is_binary(ip), do: true
  def match?(_actor, _context, _opts), do: false
end
