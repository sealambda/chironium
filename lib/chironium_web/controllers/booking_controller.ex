defmodule ChironiumWeb.BookingController do
  @moduledoc """
  Serves the public booking page, and the cancel and join links in emails.

  Opening a cancel link changes nothing; only the button on the page cancels.
  """

  use ChironiumWeb, :controller

  alias Chironium.Scheduling.CancelLink
  alias Chironium.Scheduling.JoinLink
  alias Chironium.Scheduling.Switch

  plug :put_root_layout, html: {ChironiumWeb.Layouts, :portal_root}
  plug :put_layout, false

  def show(conn, %{"slug" => slug}) do
    case Switch.fetch_organization(slug) do
      {:ok, organization} ->
        conn
        |> put_organization(organization)
        |> render(:app,
          spa?: true,
          organization: organization,
          entry: "src/booking.tsx",
          page_title: gettext("Book an appointment")
        )

      :error ->
        not_found(conn)
    end
  end

  def confirm_cancel(conn, params), do: with_link(conn, params, CancelLink, &render_state/3)

  def cancel(conn, params) do
    with_link(conn, params, CancelLink, fn conn, organization, attendee ->
      case CancelLink.cancel(attendee) do
        {:ok, _attendee} -> render_page(conn, organization, attendee, :cancelled)
        # Cancelled or past its deadline since the page was opened.
        {:error, _error} -> render_state(conn, organization, attendee)
      end
    end)
  end

  def join(conn, params) do
    with_link(conn, params, JoinLink, fn conn, organization, attendee ->
      case JoinLink.state(attendee) do
        {:open, url} ->
          redirect(conn, external: url)

        state ->
          render(conn, :join,
            state: state,
            organization: organization,
            appointment: attendee.appointment,
            page_title: gettext("Join your appointment")
          )
      end
    end)
  end

  defp with_link(conn, params, link, fun) do
    with %{"token" => token} when is_binary(token) <- params,
         {:ok, organization, attendee} <- link.fetch(token) do
      conn
      |> assign(:token, token)
      |> put_organization(organization)
      |> fun.(organization, attendee)
    else
      _ -> not_found(conn)
    end
  end

  defp render_state(conn, organization, attendee),
    do: render_page(conn, organization, attendee, CancelLink.state(attendee))

  defp render_page(conn, organization, attendee, state) do
    render(conn, :cancel,
      state: state,
      keep: conn.params["keep"] == "true" and state == :open,
      already_cancelled:
        attendee.status == :cancelled or attendee.appointment.status == :cancelled,
      organization: organization,
      appointment: attendee.appointment,
      page_title: gettext("Cancel your appointment")
    )
  end

  defp not_found(conn) do
    conn
    |> put_status(:not_found)
    |> render(:not_found, page_title: gettext("Page not found"))
  end

  # Clients see the organization's language, like patients on the portal.
  defp put_organization(conn, organization) do
    Gettext.put_locale(ChironiumWeb.Gettext, organization.preferred_locale)
    assign(conn, :locale, organization.preferred_locale)
  end
end
