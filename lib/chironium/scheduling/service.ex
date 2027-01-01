defmodule Chironium.Scheduling.Service do
  @moduledoc """
  A service patients can book, such as "Nutrition consultation, 45 min".

  https://hl7.org/fhir/R4/healthcareservice.html
  """

  use Chironium.Scheduling.Resource, type: :service, extensions: [AshArchival.Resource]

  use AshBookings.Service,
    schedule: Chironium.Scheduling.Schedule,
    service_schedule: Chironium.Scheduling.ServiceSchedule,
    accept: [:online, :video_links]

  postgres do
    table "services"
  end

  archive do
    # Appointments of a deleted service still show its name.
    exclude_read_actions [:read_including_archived]
  end

  graphql do
    queries do
      list :list_services, :list, paginate_with: nil
    end

    mutations do
      create :create_service, :create
      update :update_service, :update
      destroy :delete_service, :destroy
    end
  end

  actions do
    defaults [:read, :destroy]

    read :list do
      prepare build(sort: [name: :asc])
    end

    read :read_including_archived do
      description "Reads deleted services too. Used to label existing appointments."
    end
  end

  validations do
    validate Chironium.Scheduling.Validations.VideoLinks, on: [:create, :update]
  end

  attributes do
    attribute :online, :boolean do
      description "Takes place by video call instead of in person"
      allow_nil? false
      public? true
      default false
    end

    # Kept for practitioners who stopped providing the service, and while it takes
    # place in person, because existing online appointments still need the link.
    attribute :video_links, {:array, Chironium.Scheduling.VideoLink} do
      description "The video room of each practitioner, for online appointments"
      allow_nil? false
      public? true
      default []
      constraints nil_items?: false
    end
  end

  policies do
    policy action_type(:read) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end

    # Only power users, bypassed above, change settings.
    policy action_type([:create, :update, :destroy]) do
      forbid_if always()
    end
  end
end
