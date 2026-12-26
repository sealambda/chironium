defmodule Chironium.Health.CareTeams do
  @moduledoc "Adds practitioners to a patient's care team, which lets them see the patient."

  require Ash.Query

  alias Chironium.Health.CareTeam
  alias Chironium.Health.CareTeamParticipant

  @doc """
  Makes the practitioner an active member of one of the patient's active care
  teams, and creates a team if there is none.
  """
  def ensure_member!(patient_id, practitioner_id, opts) do
    opts = Keyword.put(opts, :authorize?, false)

    teams =
      CareTeam
      |> Ash.Query.filter(subject_patient_id == ^patient_id and status == :active)
      |> Ash.Query.sort(:id)
      |> Ash.Query.load(:participants)
      |> Ash.read!(opts)

    participations =
      teams
      |> Enum.flat_map(& &1.participants)
      |> Enum.filter(&(&1.practitioner_id == practitioner_id))

    cond do
      Enum.any?(participations, & &1.active) -> :ok
      participations != [] -> activate!(hd(participations), opts)
      true -> join!(List.first(teams), patient_id, practitioner_id, opts)
    end
  end

  defp activate!(participation, opts) do
    participation |> Ash.Changeset.for_update(:update, %{active: true}, opts) |> Ash.update!()
    :ok
  end

  defp join!(nil, patient_id, practitioner_id, opts) do
    CareTeam
    |> Ash.Changeset.for_create(:create, %{status: :active, subject_patient_id: patient_id}, opts)
    |> Ash.create!()
    |> join!(patient_id, practitioner_id, opts)
  end

  defp join!(team, _patient_id, practitioner_id, opts) do
    CareTeamParticipant
    |> Ash.Changeset.for_create(
      :create,
      %{care_team_id: team.id, practitioner_id: practitioner_id, active: true},
      opts
    )
    |> Ash.create!()

    :ok
  end
end
