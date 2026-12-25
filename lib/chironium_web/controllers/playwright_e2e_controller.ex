defmodule ChironiumWeb.PlaywrightE2EController do
  @moduledoc """
  Development-only session bootstrap for Playwright E2E tests.

  Google OAuth is not automatable without third-party secrets; this endpoint
  creates a browser session for an existing user record when `PLAYWRIGHT_E2E_SECRET` matches.
  The session response carries `returnTo`, the URL a signed-out visit was redirected from.
  """

  use ChironiumWeb, :controller
  use AshAuthentication.Phoenix.Controller

  import Ecto.Query, only: [where: 3]

  alias Chironium.Accounts.Authorization
  alias Chironium.Accounts.Invitation
  alias Chironium.Accounts.Organization
  alias Chironium.Dev.PlaywrightE2EFixtures
  alias Chironium.Scheduling.Switch
  alias Chironium.Workers.NotificationEmailWorker
  alias ChironiumWeb.SessionSignIn

  require Ash.Query

  defp secret_ok?(conn) do
    expected = Application.get_env(:chironium, :playwright_e2e_secret)

    cond do
      is_nil(expected) or expected == "" ->
        false

      true ->
        got = List.first(get_req_header(conn, "x-playwright-e2e-secret"))

        got != nil and byte_size(expected) == byte_size(got) and
          Plug.Crypto.secure_compare(expected, got)
    end
  end

  def ensure_user(conn, params) do
    if not secret_ok?(conn) do
      forbidden(conn)
    else
      email = params["email"]

      if not is_binary(email) or String.trim(email) == "" do
        conn |> put_status(:bad_request) |> text(~s(Missing "email" in JSON body.))
      else
        PlaywrightE2EFixtures.ensure_user!(email)
        conn |> put_status(:no_content) |> send_resp(204, "")
      end
    end
  end

  def create(conn, params) do
    if not secret_ok?(conn) do
      forbidden(conn)
    else
      email = normalize_email(params["email"])

      if email == "" do
        conn |> put_status(:bad_request) |> text(~s(Missing "email" in JSON body.))
      else
        case fetch_user(email) do
          {:ok, user} ->
            # Like AuthController.success: hand back where a signed-out visit
            # wanted to go, so tests can follow it as a real sign-in would.
            return_to = return_url(conn)

            case conn |> delete_session(:auth_return_state) |> SessionSignIn.sign_in(user) do
              {:ok, conn} ->
                json(conn, %{returnTo: return_to})

              :error ->
                conn
                |> put_status(:internal_server_error)
                |> text("Failed to issue session token for E2E user.")
            end

          :not_found ->
            conn
            |> put_status(:not_found)
            |> text(
              "User not found for email #{email}. POST /dev/playwright/user with that email first."
            )
        end
      end
    end
  end

  def invitation_code(conn, params) do
    if not secret_ok?(conn) do
      forbidden(conn)
    else
      email = normalize_email(params["email"])

      if email == "" do
        conn |> put_status(:bad_request) |> text(~s(Missing "email" in JSON body.))
      else
        invitation_query =
          Invitation
          |> Ash.Query.filter(email == ^email and state == :pending)
          |> Ash.Query.sort(inserted_at: :desc)

        case Ash.read_one(invitation_query, authorize?: false) do
          {:ok, nil} ->
            conn
            |> put_status(:not_found)
            |> text("No pending invitation found for #{email}.")

          {:ok, invitation} ->
            conn |> put_status(:ok) |> json(%{inviteCode: to_string(invitation.invite_code)})

          {:error, _error} ->
            conn
            |> put_status(:internal_server_error)
            |> text("Failed to fetch pending invitation for #{email}.")
        end
      end
    end
  end

  # Only the server's operator can switch scheduling on or off, so there is no screen for it.
  def switch_scheduling(conn, %{"name" => name, "enabled" => enabled?})
      when is_boolean(enabled?) do
    if secret_ok?(conn) do
      {:ok, organization} = Switch.set(to_string(fetch_organization!(name).slug), enabled?)
      json(conn, %{slug: organization.slug})
    else
      forbidden(conn)
    end
  end

  # Runs an organization's waiting reminder jobs now, because a test can't wait a day.
  def send_reminders(conn, %{"name" => name}) do
    if secret_ok?(conn) do
      tenant = Authorization.tenant_for(fetch_organization!(name).id)

      Oban.Job
      |> where([job], job.state == "scheduled")
      |> where([job], fragment("?->>'type'", job.args) == "appointment_reminder")
      |> where([job], fragment("?->'params'->>'tenant'", job.args) == ^tenant)
      |> Chironium.Repo.all()
      |> Enum.each(&NotificationEmailWorker.perform/1)

      send_resp(conn, 204, "")
    else
      forbidden(conn)
    end
  end

  @impl AshAuthentication.Phoenix.Controller
  def sign_out(conn, _params) do
    conn
    |> put_status(:no_content)
    |> send_resp(204, "")
  end

  defp fetch_organization!(name) do
    Organization
    |> Ash.Query.filter(name == ^name)
    |> Ash.read_one!(authorize?: false, not_found_error?: true)
  end

  defp return_url(conn) do
    with token when is_binary(token) <- get_session(conn, :auth_return_state),
         {:ok, url} <- ChironiumWeb.Plugs.AuthReturnState.validate_state_token(token) do
      url
    else
      _ -> nil
    end
  end

  defp forbidden(conn), do: conn |> put_status(:forbidden) |> text("Forbidden")

  defp normalize_email(email) when is_binary(email),
    do: email |> String.trim() |> String.downcase()

  defp normalize_email(_), do: ""

  defp fetch_user(email) do
    Chironium.Accounts.User
    |> Ash.Query.for_read(:get_by_email, %{email: email})
    |> Ash.read_one(authorize?: false)
    |> case do
      {:ok, nil} -> :not_found
      {:ok, user} -> {:ok, user}
      _ -> :not_found
    end
  end
end
