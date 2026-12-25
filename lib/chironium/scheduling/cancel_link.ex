defmodule Chironium.Scheduling.CancelLink do
  @moduledoc """
  The private link in a client's email that cancels one appointment.

  The link carries a signed token instead of a stored secret. It opens a page
  with a confirm button, because email scanners open links automatically.
  """

  alias Chironium.Accounts.Authorization
  alias Chironium.Accounts.Organization
  alias Chironium.Scheduling.Attendee
  alias Chironium.Scheduling.Switch

  @salt "cancel appointment"

  def url(attendee_id, tenant) do
    token = Phoenix.Token.sign(ChironiumWeb.Endpoint, @salt, {tenant, attendee_id})
    ChironiumWeb.Endpoint.url() <> "/booking/cancel?" <> URI.encode_query(token: token)
  end

  @doc """
  The client's place behind a token, with its appointment and service. Returns
  `:error` for an invalid link, or while scheduling is off.
  """
  def fetch(token) do
    # Links don't expire by age; the cancellation deadline limits what they can do.
    with {:ok, {tenant, attendee_id}} <-
           Phoenix.Token.verify(ChironiumWeb.Endpoint, @salt, token, max_age: :infinity),
         true <- Switch.enabled?(tenant),
         {:ok, organization_id} <- Authorization.organization_id_from_tenant(tenant),
         {:ok, organization} <- Ash.get(Organization, organization_id, authorize?: false),
         {:ok, attendee} <-
           Ash.get(Attendee, attendee_id,
             tenant: tenant,
             authorize?: false,
             load: [appointment: :service]
           ) do
      {:ok, organization, attendee}
    else
      _ -> :error
    end
  end

  @doc "Whether the place can be cancelled now: `:open`, `:closed` or `:too_late`."
  def state(%{appointment: appointment} = attendee) do
    now = DateTime.utc_now()

    cond do
      attendee.status != :booked or appointment.status == :cancelled -> :closed
      Scheduling.Rules.check_cancellation(appointment, appointment.service, now) == :ok -> :open
      true -> :too_late
    end
  end

  def cancel(attendee) do
    attendee
    |> Ash.Changeset.for_update(:cancel_online, %{},
      tenant: attendee.__metadata__.tenant,
      authorize?: false
    )
    |> Ash.update()
  end
end
