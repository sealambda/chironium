defmodule Chironium.Accounts.Organization do
  @moduledoc """
  Represents a business organization in the system.

  Organizations are the top-level tenant entity.
  """
  use Chironium.BaseResources.Auditable,
    otp_app: :chironium,
    domain: Chironium.Accounts,
    data_layer: AshPostgres.DataLayer,
    authorizers: [Ash.Policy.Authorizer],
    extensions: [AshGraphql.Resource, AshPaperTrail.Resource]

  postgres do
    table "organizations"

    manage_tenant do
      template ["org_", :id]
    end
  end

  graphql do
    type :organization

    queries do
      get :get_organization, :read
      list :list_organizations, :read
    end

    mutations do
      create :create_organization, :create
      update :update_organization, :update
      update :invite_users_to_organization, :invite_users
    end
  end

  paper_trail do
    mixin {Chironium.BaseResources.Auditable.PaperTrailMixin, :version_resource, [:organization]}
  end

  actions do
    defaults [
      :read,
      :destroy,
      update: [:name, :slug, :preferred_locale, :timezone, :booking_address, :booking_email]
    ]

    create :create do
      accept [:name, :slug, :timezone]
      change relate_actor(:owner)
      change Chironium.Accounts.Organization.Changes.LockCreation
    end

    update :switch_scheduling do
      description "Switches scheduling on or off. Only server commands run it, without authorization."
      accept [:scheduling_enabled]
    end

    update :invite_users do
      argument :invitations, {:array, :map} do
        allow_nil? false
      end

      change manage_relationship(:invitations, type: :create)
    end
  end

  policies do
    policy action(:create) do
      description "Authenticated users can create organisations, except in demo mode."
      # A demo visitor gets exactly one organization, created by Chironium.Demo.start/0.
      forbid_if Chironium.Demo.Checks.DemoMode
      authorize_if Chironium.Accounts.Checks.StaffActor
    end

    policy action(:invite_users) do
      description "Organisation owners and power users can invite new members."
      authorize_if relates_to_actor_via(:owner)
      authorize_if Chironium.Accounts.Checks.PowerUser
    end

    policy action(:update) do
      description "Organisation owners and power users can update organisation details."
      authorize_if relates_to_actor_via(:owner)
      authorize_if Chironium.Accounts.Checks.PowerUser
    end

    policy action(:switch_scheduling) do
      description "Nobody can switch scheduling through the API."
      forbid_if always()
    end

    policy action_type(:read) do
      authorize_if relates_to_actor_via(:owner)
      authorize_if relates_to_actor_via(:users)
    end

    # Account records are staff-only; portal actors such as a Patient never pass.
    policy always() do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end
  end

  validations do
    validate Chironium.Accounts.Validations.TimeZoneExists
  end

  attributes do
    attribute :name, :string do
      allow_nil? false
      public? true
      constraints max_length: 64
    end

    attribute :slug, :ci_string do
      allow_nil? false
      public? true
      constraints match: ~r/^[a-z0-9]+(-[a-z0-9]+)*$/, casing: :lower, max_length: 64
    end

    attribute :preferred_locale, :string do
      public? true
      allow_nil? false
      default "en"
      constraints allow_empty?: false, match: ~r/\A(en|es)\z/

      description """
      The organization's preferred locale for notifications sent to non-members
      (e.g., invitation emails for recipients who haven't signed up yet).
      Defaults to "en".
      """
    end

    attribute :timezone, :string do
      public? true
      allow_nil? false
      default "Etc/UTC"

      description """
      The IANA timezone that turns the organization's calendar dates into
      instants, for example the end of a questionnaire's due day.
      """
    end

    attribute :booking_address, :string do
      description "Public address shown to clients booking an in-person visit"
      constraints max_length: 300, trim?: true
      public? true
    end

    attribute :booking_email, :string do
      description "Public contact for scheduling questions"
      constraints max_length: 254, trim?: true, match: ~r/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/
      public? true
    end

    attribute :scheduling_enabled, :boolean do
      description "Whether the organization uses appointment scheduling"
      public? true
      allow_nil? false
      default false
    end
  end

  relationships do
    belongs_to :owner, Chironium.Accounts.User do
      description "The organization must belong to an owner, usually who created it"
      allow_nil? false
      public? true
    end

    has_many :organization_users, Chironium.Accounts.OrganizationUsers do
      description "Join resource for the many-to-many relationship between organizations and users, containing role information."
      public? true
    end

    many_to_many :users, Chironium.Accounts.User do
      description "All other users belonging to the organization are defined separately"
      through Chironium.Accounts.OrganizationUsers
      source_attribute_on_join_resource :organization_id
      destination_attribute_on_join_resource :user_id
      public? true
    end

    has_many :invitations, Chironium.Accounts.Invitation do
      description "Invitations to join the organization"
      public? true
    end
  end

  identities do
    identity :unique_slug, [:slug]
  end
end
