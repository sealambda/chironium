defmodule Chironium.Subscriptions.SubscriptionPause do
  use Chironium.BaseResources.Tenantable,
    otp_app: :chironium,
    domain: Chironium.Subscriptions,
    data_layer: AshPostgres.DataLayer,
    authorizers: [Ash.Policy.Authorizer],
    extensions: [AshGraphql.Resource, AshPaperTrail.Resource, AshArchival.Resource]

  postgres do
    table "subscription_pauses"

    # At most one open pause per subscription at any time (archived rows excluded).
    custom_indexes do
      index [:subscription_id],
        unique: true,
        where: "end_date IS NULL AND archived_at IS NULL",
        name: "subscription_pauses_one_open_per_subscription"
    end
  end

  graphql do
    type :subscription_pause

    mutations do
      create :create_subscription_pause, :create
      update :update_subscription_pause, :update
      destroy :delete_subscription_pause, :destroy
    end
  end

  paper_trail do
    mixin {Chironium.BaseResources.Auditable.PaperTrailMixin, :version_resource,
           [:subscription_pause]}
  end

  actions do
    defaults [:read]

    # Used internally by the suspend workflow.
    create :open do
      accept [:subscription_id, :start_date, :reason]
      allow_nil_input [:start_date]
    end

    # Manually record a historical pause interval, e.g. for backfilling.
    create :create do
      accept [:subscription_id, :start_date, :end_date, :reason]
      allow_nil_input [:start_date]
    end

    # Used internally by the resume/cancel workflows.
    update :close do
      accept [:end_date]
    end

    update :update do
      accept [:start_date, :end_date, :reason]
    end

    destroy :destroy
  end

  policies do
    bypass Chironium.Accounts.Checks.PowerUser do
      authorize_if always()
    end

    policy action_type(:read) do
      # The relationship check trusts any load path, so exclude non-staff actors first.
      forbid_unless Chironium.Accounts.Checks.StaffActor

      # Relationship loads (e.g. subscription → pauses) use AccessedFromRelationship.
      # Direct access uses the same visibility chain as subscriptions.
      authorize_if Chironium.CRM.Checks.AccessedFromRelationship
      authorize_if Chironium.Subscriptions.Checks.SubscriptionPauseVisibleToActor
    end

    policy action_type([:create, :update, :destroy]) do
      # Match subscription mutation policy: tenant isolation is enforced by SetTenant.
      authorize_if Chironium.Accounts.Checks.StaffActor
    end
  end

  changes do
    change {Chironium.Subscriptions.Changes.DefaultToToday, attribute: :start_date},
      on: [:create]
  end

  validations do
    validate compare(:end_date, greater_than: :start_date),
      message: "must be after the pause start date"
  end

  attributes do
    # Defaults to today in the organization's time zone; see `changes`.
    attribute :start_date, :date do
      allow_nil? false
      public? true
    end

    attribute :end_date, :date do
      allow_nil? true
      public? true
    end

    attribute :reason, :string do
      allow_nil? true
      public? true
    end
  end

  relationships do
    belongs_to :subscription, Chironium.Subscriptions.Subscription do
      public? true
      allow_nil? false
    end
  end

  calculations do
    # Zero while the pause is open; the subscription adds open pauses separately.
    calculate :closed_days, :integer, expr(fragment("GREATEST(0, ? - ?)", end_date, start_date))
  end
end
