defmodule Chironium.Scheduling.Schedule do
  @moduledoc """
  The calendar of one practitioner, room or piece of equipment.

  https://hl7.org/fhir/R4/schedule.html
  """

  use Chironium.Scheduling.Resource, type: :schedule, extensions: [AshArchival.Resource]

  use AshBookings.Schedule,
    service_schedule: Chironium.Scheduling.ServiceSchedule,
    working_hours: Chironium.Scheduling.WorkingHours,
    closure: Chironium.Scheduling.Closure

  postgres do
    table "schedules"
  end

  archive do
    # Appointments in a deleted room still show its name.
    exclude_read_actions [:read_including_archived]
  end

  graphql do
    queries do
      list :list_schedules, :read, paginate_with: nil
    end

    mutations do
      create :create_schedule, :create
      update :update_schedule, :update
      update :set_working_hours, :set_working_hours
      destroy :delete_schedule, :destroy
    end
  end

  actions do
    defaults [:read, update: [:name]]

    read :read_including_archived do
      description "Reads deleted rooms and equipment too. Used to label existing appointments."
    end

    create :create do
      description "Adds a room or a piece of equipment."
      primary? true
      accept [:name, :kind]

      validate attribute_in(:kind, [:room, :equipment]),
        message: "Practitioners get their schedule automatically."

      validate present(:name)
    end

    create :create_for_practitioner do
      accept [:kind, :practitioner_id]
    end

    destroy :destroy do
      primary? true
      require_atomic? false

      validate attribute_in(:kind, [:room, :equipment]),
        message: "A practitioner's schedule is removed with the practitioner."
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

  attributes do
    attribute :name, :string do
      description "Name of the room or equipment; practitioners use their own name"
      public? true
      constraints max_length: 100
    end
  end

  relationships do
    belongs_to :practitioner, Chironium.Health.Practitioner do
      public? true
      attribute_public? true
      read_action :read_including_archived
    end
  end

  calculations do
    calculate :bookable,
              :boolean,
              expr(
                is_nil(archived_at) and
                  (is_nil(practitioner_id) or
                     (is_nil(practitioner.archived_at) and
                        (is_nil(practitioner.active) or practitioner.active == true)))
              ) do
      description "False for a deleted room and for a practitioner who is archived or inactive"
      public? true
    end

    calculate :manageable, :boolean, Chironium.Scheduling.Calculations.Manageable do
      description "Whether you can book, move and cancel on this schedule"
      public? true
    end
  end

  identities do
    identity :unique_practitioner, [:practitioner_id]
  end
end
