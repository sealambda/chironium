defmodule Chironium.Health.Practitioner.Validations.SuccessorIsActive do
  @moduledoc """
  The `successor_id` argument, when set, must name another practitioner of the
  organization who is still active.
  """

  use Ash.Resource.Validation

  alias Chironium.Health.Practitioner

  @impl Ash.Resource.Validation
  def validate(changeset, _opts, _context) do
    case Ash.Changeset.get_argument(changeset, :successor_id) do
      nil -> :ok
      successor_id -> validate_successor(successor_id, changeset)
    end
  end

  defp validate_successor(successor_id, %{data: %{id: successor_id}}) do
    {:error, field: :successor_id, message: "cannot be the practitioner who is leaving"}
  end

  defp validate_successor(successor_id, changeset) do
    case Ash.get(Practitioner, successor_id, tenant: changeset.tenant, authorize?: false) do
      # `active` is unset on older records, which count as active everywhere else.
      {:ok, %Practitioner{active: active}} when active != false -> :ok
      _ -> {:error, field: :successor_id, message: "must be an active practitioner"}
    end
  end
end
