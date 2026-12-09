defmodule Chironium.Subscriptions.Subscription do
  use Chironium.BaseResources.Tenantable,
    otp_app: :chironium,
    domain: Chironium.Subscriptions,
    data_layer: AshPostgres.DataLayer,
    authorizers: [Ash.Policy.Authorizer],
    extensions: [
      AshGraphql.Resource,
      AshPaperTrail.Resource,
      AshStateMachine,
      AshArchival.Resource
    ]

  alias Chironium.Subscriptions.Changes.DefaultToToday

  postgres do
    table "subscriptions"
  end

  graphql do
    type :plan_subscription

    queries do
      list :list_subscriptions, :read
    end

    mutations do
      create :create_subscription, :create
      update :update_subscription, :update_subscription
      update :suspend_subscription, :suspend
      update :resume_subscription, :resume
      update :cancel_subscription, :cancel
      update :expire_subscription, :expire
    end
  end

  paper_trail do
    mixin {Chironium.BaseResources.Auditable.PaperTrailMixin, :version_resource, [:subscription]}
  end

  state_machine do
    initial_states [:active]
    default_initial_state :active

    transitions do
      transition :expire, from: :active, to: :expired
      transition :suspend, from: :active, to: :suspended
      transition :cancel, from: [:active, :suspended], to: :canceled
      transition :resume, from: [:suspended, :expired, :canceled], to: :active
    end
  end

  actions do
    defaults [:read, :destroy]

    create :create do
      primary? true
      accept [:subscriber_id, :plan_id, :start_date]
      allow_nil_input [:start_date]
    end

    create :create_with_new_subscriber do
      argument :subscriber, :map do
        allow_nil? false
      end

      accept [:start_date]
      allow_nil_input [:start_date]
      change manage_relationship(:subscriber, type: :create)
    end

    update :update_subscription do
      accept [:plan_id, :start_date]
    end

    update :expire do
      change transition_state(:expired)
    end

    update :suspend do
      require_atomic? false

      argument :reason, :string do
        allow_nil? true
      end

      # Empty means today in the organization's time zone.
      argument :suspended_at, :date

      change {DefaultToToday, argument: :suspended_at}
      validate Chironium.Subscriptions.Validations.ValidateSuspendedAt

      change transition_state(:suspended)
      change Chironium.Subscriptions.Changes.OpenPause
    end

    update :cancel do
      require_atomic? false

      # Empty means today in the organization's time zone.
      argument :end_date, :date

      change {DefaultToToday, argument: :end_date}
      change Chironium.Subscriptions.Changes.ClosePause
      change transition_state(:canceled)
    end

    update :resume do
      require_atomic? false

      # Empty means today in the organization's time zone.
      argument :end_date, :date

      change {DefaultToToday, argument: :end_date}
      validate Chironium.Subscriptions.Validations.ValidateResumedAt

      change transition_state(:active)
      change Chironium.Subscriptions.Changes.ClosePause
    end
  end

  policies do
    bypass Chironium.Accounts.Checks.PowerUser do
      authorize_if always()
    end

    policy action_type(:read) do
      # The relationship check trusts any load path, so exclude non-staff actors first.
      forbid_unless Chironium.Accounts.Checks.StaffActor
      authorize_if Chironium.CRM.Checks.AccessedFromRelationship
      authorize_if Chironium.Subscriptions.Checks.SubscriptionVisibleToActor
    end

    policy action_type([:create, :update, :destroy]) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end
  end

  changes do
    change {DefaultToToday, attribute: :start_date}, on: [:create]
  end

  attributes do
    # Defaults to today in the organization's time zone; see `changes`.
    attribute :start_date, :date do
      allow_nil? false
      public? true
    end
  end

  relationships do
    belongs_to :subscriber, Chironium.CRM.Person do
      public? true
      allow_nil? false
    end

    belongs_to :plan, Chironium.Subscriptions.Plan do
      public? true
      allow_nil? false
    end

    has_many :pauses, Chironium.Subscriptions.SubscriptionPause do
      public? true
    end
  end

  calculations do
    calculate :effective_end_date, :date, Chironium.Subscriptions.Calculations.EffectiveEndDate do
      public? true
    end
  end

  aggregates do
    sum :closed_paused_days, :pauses, :closed_days

    first :open_pause_start_date, :pauses, :start_date do
      filter expr(is_nil(end_date))
    end
  end
end
