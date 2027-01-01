defmodule Chironium.Health.PatientContact do
  @moduledoc "Resolves current contact details for patient communications."

  @doc """
  The patient's email address, from their person record, or `nil`. It is the
  `preferred` one while they still have it, and otherwise their first.
  """
  def email(patient_id, tenant, preferred \\ nil) do
    case Ash.get(Chironium.Health.Patient, patient_id,
           tenant: tenant,
           authorize?: false,
           load: [:person]
         ) do
      {:ok, %{person: %{telecom: telecom}}} when is_list(telecom) ->
        emails =
          for %{system: :email, value: value} when is_binary(value) and value != "" <- telecom,
              do: value

        Enum.find(emails, List.first(emails), &same_email?(&1, preferred))

      _ ->
        nil
    end
  end

  defp same_email?(_email, nil), do: false
  defp same_email?(email, preferred), do: String.downcase(email) == String.downcase(preferred)
end
