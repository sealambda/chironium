defmodule Chironium.Scheduling.Validations.ClientVisibleToActor do
  @moduledoc """
  A practitioner can only book patients they can already see. Booking adds them
  to the care team, so any other patient ID would grant access to that patient.
  """

  use Ash.Resource.Validation

  @impl true
  def validate(changeset, _opts, %{actor: %{__struct__: Chironium.Health.Practitioner} = actor}) do
    case Ash.Changeset.get_argument(changeset, :client_id) do
      nil ->
        :ok

      patient_id ->
        case Ash.get(Chironium.Health.Patient, patient_id,
               actor: actor,
               tenant: changeset.tenant
             ) do
          {:ok, _patient} -> :ok
          {:error, _hidden} -> {:error, field: :client_id, message: "Patient not found."}
        end
    end
  end

  def validate(_changeset, _opts, _context), do: :ok
end
