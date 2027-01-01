defmodule ChironiumWeb.BookingHTML do
  @moduledoc "Pages rendered by `ChironiumWeb.BookingController`."

  use ChironiumWeb, :html

  embed_templates "booking_html/*"

  slot :inner_block, required: true

  @doc "A single centered card, like the portal's confirm page."
  def card(assigns) do
    ~H"""
    <%!-- The auth colors default to dark; follow the device instead. --%>
    <script>
      if (matchMedia("(prefers-color-scheme: light)").matches) document.documentElement.dataset.authTheme = "light";
    </script>
    <main class="flex min-h-full items-center justify-center bg-auth-bg p-4 text-auth-fg antialiased">
      <div class="w-full max-w-md rounded-auth-lg border border-auth-border bg-auth-card shadow-sm">
        <div class="flex flex-col gap-4 p-6">{render_slot(@inner_block)}</div>
      </div>
    </main>
    """
  end
end
