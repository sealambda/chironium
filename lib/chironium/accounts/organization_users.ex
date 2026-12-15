defmodule Chironium.Accounts.OrganizationUsers do
  @moduledoc """
  Public-schema join table for organization access control.

  Determines which organizations a user can access and with what roles.
  One row per (organization, user) pair.
  """
  use Chironium.BaseResources.Auditable,
    otp_app: :chironium,
    domain: Chironium.Accounts,
    data_layer: AshPostgres.DataLayer,
    authorizers: [Ash.Policy.Authorizer],
    extensions: [AshPaperTrail.Resource, AshGraphql.Resource]

  postgres do
    table "organization_users"
  end

  graphql do
    type :organization_user

    mutations do
      update :update_organization_user, :update
      destroy :remove_organization_member, :remove
    end
  end

  paper_trail do
    mixin {Chironium.BaseResources.Auditable.PaperTrailMixin, :version_resource,
           [:organization_user]}

    # Memberships are hard-deleted, so their versions must outlive the row.
    reference_source? false
  end

  actions do
    defaults [:read, :destroy, create: :*, update: :*]

    destroy :remove do
      description "Removes a member from the organization, together with the access granted to them."
      require_atomic? false

      argument :reassign_to_practitioner_id, :uuid do
        description "Practitioner who takes over the member's patients. Unset leaves those patients without the member."
      end

      change Chironium.Accounts.OrganizationUser.Changes.RevokePrincipalGrants
    end
  end

  policies do
    # Allow AshAuthentication to perform its operations.
    bypass AshAuthentication.Checks.AshAuthenticationInteraction do
      authorize_if always()
    end

    policy action(:read) do
      authorize_if accessing_from(Chironium.Accounts.Organization, :organization_users)
      authorize_if accessing_from(Chironium.Accounts.Organization, :users)
      authorize_if relates_to_actor_via([:organization, :owner])
      authorize_if relates_to_actor_via([:organization, :users])
      authorize_if relates_to_actor_via(:user)
    end

    policy action(:update) do
      authorize_if Chironium.Accounts.Checks.PowerUser
    end

    # The owner's access comes from owning the organization, so removing their
    # membership would change nothing; and nobody removes themselves.
    policy action_type(:destroy) do
      forbid_unless Chironium.Accounts.Checks.PowerUser
      forbid_if expr(user_id == organization.owner_id)
      forbid_if expr(user_id == ^actor(:id))
      authorize_if always()
    end

    # Account records are staff-only; portal actors such as a Patient never pass.
    policy always() do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end
  end

  attributes do
    attribute :role, Chironium.Accounts.OrganizationUser.Role do
      description "Organization-level role used for high-level authorization checks."
      allow_nil? false
      public? true
      default :member
    end
  end

  relationships do
    belongs_to :organization, Chironium.Accounts.Organization do
      allow_nil? false
      public? true
    end

    belongs_to :user, Chironium.Accounts.User do
      allow_nil? false
      public? true
    end

    has_many :principal_grants, Chironium.Accounts.PrincipalGrant do
      description "Principal grants linked to this member (tenant-scoped)."
      destination_attribute :user_id
      source_attribute :user_id
      public? true
    end
  end

  identities do
    identity :unique_organization_user, [:organization_id, :user_id]
  end
end
