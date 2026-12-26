defmodule Chironium.Scheduling.VideoLink do
  @moduledoc """
  The video room where one practitioner gives an online service, such as their
  personal Zoom room. All of the practitioner's patients use the same room.
  """

  use Ash.Resource,
    data_layer: :embedded,
    extensions: [AshGraphql.Resource]

  graphql do
    type :video_link
  end

  @doc """
  Whether patients can book the service with this practitioner. An online service
  needs their video link, which can be missing after they return to the organization.
  """
  def offered?(%{online: false}, _schedule), do: true

  def offered?(%{video_links: links}, schedule),
    do: Enum.any?(links, &(&1.schedule_id == schedule.id))

  attributes do
    attribute :schedule_id, :uuid do
      allow_nil? false
      public? true
    end

    # Patients are sent to this address, so only secure web pages are accepted.
    attribute :url, :string do
      allow_nil? false
      public? true
      constraints max_length: 2000, match: ~r{\Ahttps://[^\s/?#@]+\.[^\s/?#@]+([/?#]\S*)?\z}i
    end
  end
end
