defmodule Mix.Tasks.Chironium.Scheduling do
  @moduledoc """
  Switches appointment scheduling on or off for one organization.

      mix chironium.scheduling on my-clinic
      mix chironium.scheduling off my-clinic

  In production, use `Chironium.Release.switch_scheduling/2`.
  """
  @shortdoc "Switches scheduling on or off for an organization"

  use Mix.Task

  @impl true
  def run([state, slug]) when state in ["on", "off"] do
    Mix.Task.run("app.start")
    Chironium.Release.switch_scheduling(slug, state == "on")
  end

  def run(_args), do: Mix.raise("Usage: mix chironium.scheduling on|off <organization-slug>")
end
