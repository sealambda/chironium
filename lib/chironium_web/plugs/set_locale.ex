defmodule ChironiumWeb.Plugs.SetLocale do
  @moduledoc """
  Sets the Gettext locale for the current request.

  Resolution order:
  1. `locale` query parameter (the sign-in page's language menu), which is also
     saved to the `PARAGLIDE_LOCALE` cookie so the app opens in that language.
  2. `x-chironium-locale` request header (sent by the frontend).
  3. `PARAGLIDE_LOCALE` cookie (written by Paraglide on the client).
  4. `Accept-Language` header (browser default).
  5. Fallback to `"en"`.
  """
  @behaviour Plug

  @locale_header "x-chironium-locale"
  @locale_cookie "PARAGLIDE_LOCALE"
  @supported_locales ~w(en es)
  @fallback_locale "en"
  # Matches the lifetime Paraglide gives the cookie.
  @cookie_max_age 34_560_000

  def init(opts), do: opts

  def call(conn, _opts) do
    conn = Plug.Conn.fetch_query_params(conn)
    chosen = validate_locale(conn.query_params["locale"])

    locale =
      chosen ||
        from_header(conn) ||
        from_cookie(conn) ||
        from_accept_language(conn) ||
        @fallback_locale

    Gettext.put_locale(ChironiumWeb.Gettext, locale)
    conn |> remember(chosen) |> Plug.Conn.assign(:locale, locale)
  end

  defp remember(conn, nil), do: conn

  # Paraglide reads the cookie in the browser, so it can't be HTTP-only.
  defp remember(conn, locale) do
    Plug.Conn.put_resp_cookie(conn, @locale_cookie, locale,
      http_only: false,
      max_age: @cookie_max_age
    )
  end

  @doc """
  Passes the request's locale to a LiveView session. The connected LiveView runs in
  another process and can't read cookies, so without it the page falls back to English.
  """
  def live_session(conn), do: %{"locale" => conn.assigns[:locale]}

  defp from_header(conn) do
    conn
    |> Plug.Conn.get_req_header(@locale_header)
    |> List.first()
    |> validate_locale()
  end

  defp from_cookie(conn) do
    conn.cookies[@locale_cookie]
    |> validate_locale()
  end

  # Parse the first matching locale from the Accept-Language header.
  defp from_accept_language(conn) do
    conn
    |> Plug.Conn.get_req_header("accept-language")
    |> List.first()
    |> parse_accept_language()
  end

  defp parse_accept_language(nil), do: nil

  defp parse_accept_language(header) do
    header
    |> String.split(",")
    |> Enum.map(fn part ->
      part |> String.split(";") |> List.first() |> String.trim() |> String.downcase()
    end)
    |> Enum.find_value(fn tag ->
      # Match "es-AR" → "es", "en-US" → "en", or exact "en"/"es".
      lang = tag |> String.split("-") |> List.first()
      validate_locale(lang)
    end)
  end

  defp validate_locale(locale) when locale in @supported_locales, do: locale
  defp validate_locale(_), do: nil
end
