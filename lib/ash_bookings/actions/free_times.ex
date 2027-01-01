defmodule AshBookings.Actions.FreeTimes do
  @moduledoc "Lists free times for staff, who skip the notice and horizon of online booking."

  use Ash.Resource.Actions.Implementation

  alias AshBookings.Demand
  alias AshBookings.Error
  alias AshBookings.FreeTimes
  alias AshBookings.LocalTime
  alias AshBookings.Scope

  @impl true
  def run(%{arguments: arguments} = input, _opts, context) do
    scope = Scope.new(input.resource, context)
    {_start, latest} = LocalTime.days(arguments.to, arguments.to, scope.time_zone)

    with {:ok, demand, except} <- demand(scope, arguments) do
      {:ok,
       FreeTimes.list(scope, demand, arguments.from, arguments.to, {scope.now, latest}, except)}
    end
  end

  defp demand(scope, %{appointment_id: id} = arguments) when is_binary(id) do
    case Ash.get(scope.resources.appointment, id, Scope.opts(scope)) do
      {:ok, %{status: :cancelled}} ->
        {:error, Error.exception(code: :not_open)}

      {:ok, appointment} ->
        {:ok, Demand.for_appointment(scope, appointment, arguments[:schedule_id]), [id]}

      {:error, error} ->
        {:error, error}
    end
  end

  defp demand(scope, %{service_id: id} = arguments) when is_binary(id) do
    with {:ok, service} <- Ash.get(scope.resources.service, id, Scope.opts(scope)),
         do:
           {:ok,
            Demand.for_service(scope, service, [arguments[:schedule_id], arguments[:staff_id]]),
            []}
  end

  defp demand(_scope, _arguments), do: {:error, Error.exception(code: :not_bookable)}
end
