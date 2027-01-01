defmodule Chironium.Scheduling.Checks.SchedulingEnabled do
  @moduledoc "Passes while the request's organization has scheduling switched on."

  use Ash.Policy.SimpleCheck

  @impl true
  def describe(_opts), do: "scheduling is on for the organization"

  @impl true
  def match?(_actor, %{subject: %{tenant: tenant}}, _opts),
    do: Chironium.Scheduling.Switch.enabled?(tenant)

  def match?(_actor, _context, _opts), do: false
end
