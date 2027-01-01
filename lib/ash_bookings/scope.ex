defmodule AshBookings.Scope do
  @moduledoc """
  What one scheduling operation works with: the application's resources, the
  tenant, the actor recorded in the history, and the organization's time zone.
  """

  alias Ash.Resource.Info

  @enforce_keys [:resources, :tenant, :time_zone, :listener, :offered?, :now]
  defstruct [:resources, :tenant, :actor, :time_zone, :listener, :offered?, :now, shared: %{}]

  @type t :: %__MODULE__{}

  @doc "Builds the scope from the application's appointment resource."
  def new(appointment, context) do
    tenant = Map.get(context, :tenant)
    config = appointment.__ash_bookings__()

    %__MODULE__{
      resources: resources(appointment),
      tenant: tenant,
      actor: Map.get(context, :actor),
      time_zone: config.time_zone.(tenant),
      listener: config.listener,
      offered?: config.offered?,
      shared: get_in(context, [Access.key(:source_context, %{}), :shared]) || %{},
      now: DateTime.truncate(DateTime.utc_now(), :second)
    }
  end

  @doc "The same, from any resource with an `appointment` or `appointments` relationship."
  def from_related(resource, context) do
    relationship =
      Info.relationship(resource, :appointment) || Info.relationship(resource, :appointments)

    new(relationship.destination, context)
  end

  @doc """
  Options for the library's own reads and writes. The application's policies
  have already authorized the action these belong to.
  """
  def opts(%__MODULE__{} = scope),
    do: [tenant: scope.tenant, actor: scope.actor, authorize?: false]

  defp resources(appointment) do
    allocation = destination(appointment, :allocations)
    schedule = destination(allocation, :schedule)

    %{
      appointment: appointment,
      service: destination(appointment, :service),
      attendee: destination(appointment, :attendees),
      allocation: allocation,
      schedule: schedule,
      working_hours: destination(schedule, :working_hours),
      closure: destination(schedule, :closures)
    }
  end

  defp destination(resource, name), do: Info.relationship(resource, name).destination
end
