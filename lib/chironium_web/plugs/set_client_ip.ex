defmodule ChironiumWeb.Plugs.SetClientIp do
  @moduledoc "Passes the visitor's address to Ash actions, which rate-limit bookings by it."

  @behaviour Plug

  @impl true
  def init(opts), do: opts

  @impl true
  def call(conn, _opts) do
    Ash.PlugHelpers.set_context(conn, %{
      client_ip: ChironiumWeb.Plugs.PortalRateLimit.client_ip(conn)
    })
  end
end
