defmodule Chironium.Health.Practitioner do
  @moduledoc """
  A person who is directly or indirectly involved in the provisioning of healthcare or related services.

  https://hl7.org/fhir/R5/practitioner.html
  """

  use Chironium.BaseResources.Tenantable,
    otp_app: :chironium,
    domain: Chironium.Health,
    data_layer: AshPostgres.DataLayer,
    authorizers: [Ash.Policy.Authorizer],
    extensions: [AshGraphql.Resource, AshPaperTrail.Resource, AshArchival.Resource]

  postgres do
    table "practitioners"
  end

  archive do
    # Appointments of an archived practitioner still show who they were with.
    exclude_read_actions [:read_including_archived]
  end

  graphql do
    type :practitioner

    mutations do
      create :create_practitioner, :create

      update :update_practitioner, :update

      destroy :delete_practitioner, :destroy
    end

    queries do
      get :get_practitioner, :read
      list :list_practitioners, :read
    end
  end

  paper_trail do
    mixin {Chironium.BaseResources.Auditable.PaperTrailMixin, :version_resource, [:practitioner]}
  end

  actions do
    defaults [:read, :destroy, create: :*, update: :*]

    read :read_including_archived do
      description "Reads archived practitioners too. Used to label their appointments."
    end

    update :retire do
      description """
      Marks the practitioner inactive and takes them out of their care teams.
      The record stays, so past prescriptions and notes keep their author.
      """

      accept []
      require_atomic? false

      argument :successor_id, :uuid do
        description "Practitioner who joins every care team the retiree leaves. Unset leaves those patients without them."
      end

      validate Chironium.Health.Practitioner.Validations.SuccessorIsActive do
        before_action? true
      end

      change set_attribute(:active, false)
      change Chironium.Health.Practitioner.Changes.HandOverCareTeams
    end
  end

  policies do
    # Org owners and power-user-role members can manage practitioners.
    bypass Chironium.Accounts.Checks.PowerUser do
      authorize_if always()
    end

    # Any staff actor in the org can read the practitioner list.
    policy action_type(:read) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end

    # Write actions are restricted to power users (bypassed above).
    policy action_type([:create, :update, :destroy]) do
      forbid_if always()
    end
  end

  changes do
    change Chironium.Health.Practitioner.Changes.AddSchedule, on: [:create]
  end

  attributes do
    attribute :name, {:array, Chironium.Datatypes.HumanName} do
      allow_nil? false
      public? true
    end

    attribute :active, :boolean do
      description "Whether this practitioner's record is in active use"
      public? true
    end

    attribute :birth_date, :date do
      public? true
    end
  end

  relationships do
    has_many :care_team_participations, Chironium.Health.CareTeamParticipant do
      description "Care teams where this practitioner participates"
      public? true
      destination_attribute :practitioner_id
    end
  end
end
