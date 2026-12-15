defmodule Chironium.Health.Practitioner.Changes.HandOverCareTeams do
  @moduledoc """
  Takes the practitioner out of every care team and, when the `successor_id`
  argument is set, adds the successor to those same teams.

  The successor joins a team even when other practitioners stay on it, so every
  patient the practitioner had ends up with the successor. Without a successor
  the patients are left to whoever else is on their care team, or unassigned.
  """

  use Ash.Resource.Change

  require Ash.Query

  alias Chironium.Health.CareTeamParticipant

  @impl Ash.Resource.Change
  def change(changeset, _opts, context) do
    Ash.Changeset.after_action(changeset, fn changeset, practitioner ->
      opts = Ash.Scope.to_opts(context, authorize?: false)
      successor_id = Ash.Changeset.get_argument(changeset, :successor_id)

      practitioner.id
      |> leave_care_teams(opts)
      |> join_care_teams(successor_id, opts)

      {:ok, practitioner}
    end)
  end

  # Returns the IDs of the care teams the practitioner left.
  defp leave_care_teams(practitioner_id, opts) do
    participations = Ash.Query.filter(CareTeamParticipant, practitioner_id == ^practitioner_id)
    care_team_ids = participations |> Ash.read!(opts) |> Enum.map(& &1.care_team_id)

    Ash.bulk_destroy!(participations, :destroy, %{}, [strategy: [:atomic, :stream]] ++ opts)

    care_team_ids
  end

  defp join_care_teams(_care_team_ids, nil, _opts), do: :ok

  defp join_care_teams(care_team_ids, successor_id, opts) do
    already_joined =
      CareTeamParticipant
      |> Ash.Query.filter(practitioner_id == ^successor_id and care_team_id in ^care_team_ids)
      |> Ash.read!(opts)
      |> Enum.map(& &1.care_team_id)

    (care_team_ids -- already_joined)
    |> Enum.map(&%{care_team_id: &1, practitioner_id: successor_id})
    |> Ash.bulk_create!(CareTeamParticipant, :create, opts)

    :ok
  end
end
