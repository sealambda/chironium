defmodule Scheduling.Sessions do
  @moduledoc "Group sessions: one appointment with several places."

  require Ash.Query

  alias Scheduling.Rules
  alias Scheduling.Scope

  @doc "Upcoming sessions of `service` that clients can still see online, full ones included."
  def open(%Scope{} = scope, service) do
    if service.staff_only do
      []
    else
      {earliest, latest} = Rules.client_window(scope, service)

      scope.resources.appointment
      |> Ash.Query.filter(
        service_id == ^service.id and places > 1 and status == :booked and
          starts_at >= ^earliest and starts_at < ^latest
      )
      |> Ash.Query.sort([:starts_at, :id])
      |> Ash.Query.load([:places_left, allocations: :schedule])
      |> Ash.read!(Scope.opts(scope))
    end
  end
end
