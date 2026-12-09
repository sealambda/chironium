defmodule Chironium.Accounts.OrganizationCalendar do
  @moduledoc """
  Dates as an organization sees them: its own time zone decides when a day starts,
  so a plan ending today has ended at local midnight, not at UTC midnight.
  """

  alias Chironium.Accounts.Authorization
  alias Chironium.Accounts.Organization

  @fallback_time_zone "Etc/UTC"

  @doc """
  The IANA time zone of the organization that owns `tenant`, or UTC when unknown.

  Remembered in the calling process, because one list request builds many date
  expressions. Bandit clears the process dictionary between requests, so a time zone
  change shows up on the next request.
  """
  @spec time_zone(String.t() | nil) :: String.t()
  def time_zone(tenant) do
    key = {__MODULE__, :time_zone, tenant}

    case Process.get(key) do
      nil -> tap(lookup_time_zone(tenant), &Process.put(key, &1))
      time_zone -> time_zone
    end
  end

  defp lookup_time_zone(tenant) do
    with {:ok, organization_id} <- Authorization.organization_id_from_tenant(tenant),
         {:ok, organization} <- Ash.get(Organization, organization_id, authorize?: false) do
      organization.timezone
    else
      _ -> @fallback_time_zone
    end
  end

  @doc """
  The first instant of `day` in `time_zone`, in UTC. A daylight saving change can skip or
  repeat midnight; either way the day starts at its first instant.
  """
  @spec start_of_day(Date.t(), String.t()) :: DateTime.t()
  def start_of_day(day, time_zone) do
    case DateTime.new(day, ~T[00:00:00], time_zone) do
      {:ok, start} -> start
      {:gap, _before, start} -> start
      {:ambiguous, start, _later} -> start
    end
    |> DateTime.shift_zone!("Etc/UTC")
  end

  @doc "Today's date in the time zone of the organization that owns `tenant`."
  @spec today(String.t() | nil) :: Date.t()
  def today(tenant), do: tenant |> time_zone() |> DateTime.now!() |> DateTime.to_date()
end
