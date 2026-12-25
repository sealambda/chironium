defmodule Chironium.Scheduling.Validations.LaterOnOwnSchedule do
  @moduledoc """
  Changing "this and all later ones" is refused to a practitioner when a
  colleague has one of the later appointments. The policies only check the first.
  """

  use Ash.Resource.Validation

  require Ash.Query

  alias Chironium.Scheduling.Appointment
  alias Chironium.Scheduling.SeriesWithColleague
  alias Chironium.Scheduling.StaffAccess

  @impl true
  def validate(
        %{data: %{series_id: series_id, starts_at: starts_at}} = changeset,
        _opts,
        %{actor: %{__struct__: Chironium.Health.Practitioner} = actor}
      )
      when is_binary(series_id) do
    ids = StaffAccess.practitioner_ids(actor)

    with :later <- Ash.Changeset.get_argument(changeset, :scope),
         true <-
           Appointment
           |> Ash.Query.filter(
             series_id == ^series_id and starts_at > ^starts_at and status == :booked and
               not exists(allocations, active == true and schedule.practitioner_id in ^ids)
           )
           |> Ash.exists?(tenant: changeset.tenant, authorize?: false) do
      {:error, SeriesWithColleague.exception([])}
    else
      _own -> :ok
    end
  end

  def validate(_changeset, _opts, _context), do: :ok

  # Lets the internal updates, which have no `scope`, stay atomic.
  @impl true
  def atomic(changeset, opts, context), do: validate(changeset, opts, context)
end
