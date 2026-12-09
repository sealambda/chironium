defmodule ChironiumWeb.PageController do
  use ChironiumWeb, :controller

  def app(conn, _params) do
    # The root layout loads the React bundle only for the SPA shell.
    conn |> assign(:spa, true) |> render(:app)
  end

  def legacy_customers(conn, _params) do
    path = String.replace_prefix(conn.request_path, "/app/customers", "/app/patients")
    query = if conn.query_string == "", do: "", else: "?" <> conn.query_string

    redirect(conn, to: path <> query)
  end
end
