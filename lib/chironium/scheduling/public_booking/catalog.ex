defmodule Chironium.Scheduling.PublicBooking.Catalog do
  @moduledoc "Finds what an organization offers online."

  require Ash.Query

  alias Chironium.Accounts.Authorization
  alias Chironium.Health.QuestionnaireRequests
  alias Chironium.Scheduling.Appointment
  alias Chironium.Scheduling.Service
  alias Chironium.Scheduling.Switch

  @doc "The organization and its library scope, or \"not found\" while scheduling is off."
  def open(slug) do
    case Switch.fetch_organization(slug) do
      {:ok, organization} ->
        scope =
          Scheduling.Scope.new(Appointment, %{
            tenant: Authorization.tenant_for(organization.id),
            actor: nil
          })

        {:ok, organization, scope}

      :error ->
        {:error, Ash.Error.Query.NotFound.exception(resource: Chironium.Accounts.Organization)}
    end
  end

  @doc "Services clients can book, each with its `schedules` that are still offered. All have a practitioner."
  def services(scope) do
    Service
    |> Ash.Query.filter(
      staff_only == false and exists(schedules, kind == :staff and bookable == true)
    )
    |> Ash.Query.sort(:name)
    |> load_schedules()
    |> Ash.read!(Scheduling.Scope.opts(scope))
    |> Enum.map(&offered_schedules(&1, scope))
    |> Enum.filter(fn service -> Enum.any?(service.schedules, &(&1.kind == :staff)) end)
  end

  # Sessions keep what the service was when they were scheduled, so each one is
  # checked on its own.
  defp offered_schedules(%{places: places} = service, _scope) when places > 1, do: service

  defp offered_schedules(service, scope) do
    schedules = Enum.filter(service.schedules, &Scheduling.Rules.offered?(scope, service, &1))
    %{service | schedules: schedules}
  end

  def fetch_service(scope, id) do
    Service
    |> Ash.Query.filter(id == ^id and staff_only == false)
    |> load_schedules()
    |> Ash.read_one!(Scheduling.Scope.opts(scope))
    |> case do
      nil -> {:error, Scheduling.Error.exception(code: :not_bookable)}
      service -> {:ok, service}
    end
  end

  @doc "The name of the practitioner an appointment is with. Needs `allocations: [schedule: :practitioner]`."
  def practitioner_name(appointment) do
    Enum.find_value(appointment.allocations, fn allocation ->
      allocation.active && allocation.schedule.practitioner &&
        QuestionnaireRequests.display_name(allocation.schedule.practitioner.name)
    end)
  end

  @doc "Whether an appointment is with the chosen practitioner. Anyone matches when none is chosen."
  def with_schedule?(_appointment, nil), do: true

  def with_schedule?(appointment, schedule_id),
    do: Enum.any?(appointment.allocations, &(&1.active and &1.schedule_id == schedule_id))

  defp load_schedules(query) do
    schedules =
      Chironium.Scheduling.Schedule
      |> Ash.Query.filter(bookable == true)
      |> Ash.Query.load(:practitioner)

    Ash.Query.load(query, schedules: schedules)
  end
end
