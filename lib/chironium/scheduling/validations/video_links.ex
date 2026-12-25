defmodule Chironium.Scheduling.Validations.VideoLinks do
  @moduledoc """
  Every practitioner of an online service needs a video link, so that no patient
  books an appointment without a way to join it.
  """

  use Ash.Resource.Validation

  require Ash.Query

  alias Ash.Changeset
  alias Chironium.Scheduling.Schedule

  @impl true
  def validate(changeset, _opts, _context) do
    linked = changeset |> Changeset.get_attribute(:video_links) |> Enum.map(& &1.schedule_id)

    if Changeset.get_attribute(changeset, :online) and
         missing?(schedule_ids(changeset), linked, changeset.tenant),
       do: {:error, field: :video_links, message: "Every practitioner needs a video link."},
       else: :ok
  end

  defp missing?(schedule_ids, linked, tenant) do
    Schedule
    |> Ash.Query.filter(
      id in ^schedule_ids and id not in ^linked and kind == :staff and bookable == true
    )
    |> Ash.exists?(tenant: tenant, authorize?: false)
  end

  defp schedule_ids(%{action_type: :update} = changeset) do
    case Changeset.fetch_argument(changeset, :schedule_ids) do
      {:ok, ids} when is_list(ids) ->
        ids

      _kept ->
        changeset.data
        |> Ash.load!(:service_schedules, tenant: changeset.tenant, authorize?: false)
        |> Map.fetch!(:service_schedules)
        |> Enum.map(& &1.schedule_id)
    end
  end

  defp schedule_ids(changeset), do: Changeset.get_argument(changeset, :schedule_ids) || []
end
