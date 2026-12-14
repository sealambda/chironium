defmodule ChironiumWeb.PageControllerTest do
  # The email and demo flags are global application env.
  use ChironiumWeb.ConnCase, async: false

  import Chironium.Generator

  setup %{conn: conn} do
    stub_vite_manifest()
    {:ok, token, _claims} = AshAuthentication.Jwt.token_for_user(generate(user()))
    {:ok, conn: conn |> Plug.Test.init_test_session(%{}) |> put_session("user_token", token)}
  end

  test "tells the SPA that email is on", %{conn: conn} do
    assert conn |> get(~p"/app") |> html_response(200) =~
             ~s(<meta name="chironium:email-enabled" content="true")
  end

  test "tells the SPA that email is off", %{conn: conn} do
    Chironium.DataCase.disable_email()

    assert conn |> get(~p"/app") |> html_response(200) =~
             ~s(<meta name="chironium:email-enabled" content="false")
  end

  test "tells the SPA about demo mode only when it is on", %{conn: conn} do
    refute conn |> get(~p"/app") |> html_response(200) =~ "chironium:demo"

    Chironium.DataCase.enable_demo_mode()

    assert conn |> get(~p"/app") |> html_response(200) =~
             ~s(<meta name="chironium:demo" content="true")
  end

  test "declares the visitor's language on the page", %{conn: conn} do
    assert conn |> get(~p"/app") |> html_response(200) =~ ~s(<html lang="en")

    assert conn
           |> put_req_cookie("PARAGLIDE_LOCALE", "es")
           |> get(~p"/app")
           |> html_response(200) =~ ~s(<html lang="es")
  end

  test "redirects links from before customers became patients", %{conn: conn} do
    assert conn |> get("/app/customers") |> redirected_to() == "/app/patients"

    assert conn |> get("/app/customers/abc123?tab=feed") |> redirected_to() ==
             "/app/patients/abc123?tab=feed"
  end

  # Elsewhere the bundle throws: 'Root element with id "root" not found.'
  test "loads the React bundle on the SPA shell only", %{conn: conn} do
    assert conn |> get(~p"/app") |> html_response(200) =~ ~r{assets/main[-.]}

    sign_in = build_conn() |> get(~p"/sign-in") |> html_response(200)
    refute sign_in =~ ~r{assets/main[-.]}
    assert sign_in =~ ~r{assets/app[-.]}
  end
end
