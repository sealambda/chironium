defmodule Chironium.Scheduling.ClientLink do
  @moduledoc """
  Private links to one client's place, for their emails. They carry a signed
  token instead of a stored secret. Each purpose has its own `salt`, so a link to
  join can't be turned into one to cancel.
  """

  alias Chironium.Accounts.Authorization
  alias Chironium.Accounts.Organization
  alias Chironium.Scheduling.Attendee
  alias Chironium.Scheduling.Switch

  def url(path, salt, attendee_id, tenant) do
    token = Phoenix.Token.sign(ChironiumWeb.Endpoint, salt, {tenant, attendee_id})
    ChironiumWeb.Endpoint.url() <> path <> "?" <> URI.encode_query(token: token)
  end

  @doc """
  The client's place behind a token, with `load`. Returns `:error` for an invalid
  link, or while scheduling is off.
  """
  def fetch(salt, token, load) do
    # Links don't expire by age; the state of the appointment limits what they can do.
    with {:ok, {tenant, attendee_id}} <-
           Phoenix.Token.verify(ChironiumWeb.Endpoint, salt, token, max_age: :infinity),
         true <- Switch.enabled?(tenant),
         {:ok, organization_id} <- Authorization.organization_id_from_tenant(tenant),
         {:ok, organization} <- Ash.get(Organization, organization_id, authorize?: false),
         {:ok, attendee} <-
           Ash.get(Attendee, attendee_id, tenant: tenant, authorize?: false, load: load) do
      {:ok, organization, attendee}
    else
      _ -> :error
    end
  end
end
