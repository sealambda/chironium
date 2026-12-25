defmodule Chironium.CRM.Person do
  use Chironium.BaseResources.Tenantable,
    otp_app: :chironium,
    domain: Chironium.CRM,
    data_layer: AshPostgres.DataLayer,
    authorizers: [Ash.Policy.Authorizer],
    extensions: [AshGraphql.Resource, AshPaperTrail.Resource, AshArchival.Resource]

  postgres do
    table "persons"

    custom_indexes do
      index :name, using: "gin"
    end
  end

  archive do
    archive_related [
      :patients
    ]
  end

  graphql do
    type :person

    mutations do
      create :create_person, :create

      update :update_person, :update

      destroy :delete_person, :destroy
    end

    queries do
      get :get_person, :read
      list :list_persons, :list
    end
  end

  paper_trail do
    mixin {Chironium.BaseResources.Auditable.PaperTrailMixin, :version_resource, [:person]}
  end

  actions do
    defaults [:destroy, create: :*, update: :*]

    read :read do
      primary? true
      pagination keyset?: true
    end

    read :list do
      pagination keyset?: true, countable: true

      argument :unassigned, :boolean do
        description "When true, returns only persons with no active practitioner assignment."
        default false
      end

      argument :practitioner_ids, {:array, :uuid} do
        description "Returns only persons assigned to any of these practitioners through an active care team."
      end

      argument :hide_finished_plans, :boolean do
        description "When true, excludes persons whose most recent plan has finished."
        default false
      end

      argument :patients_only, :boolean do
        description "When true, leaves out persons who are not patients."
        default false
      end

      argument :search, :string do
        description "Returns only persons whose display name contains this text, ignoring case."
      end

      filter expr(
               if ^arg(:unassigned) do
                 not exists(
                   patients,
                   exists(
                     care_teams,
                     status == :active and exists(participants, active == true)
                   )
                 )
               else
                 true
               end and
                 if is_nil(^arg(:practitioner_ids)) do
                   true
                 else
                   exists(
                     patients,
                     exists(
                       care_teams,
                       status == :active and
                         exists(
                           participants,
                           active == true and practitioner_id in ^arg(:practitioner_ids)
                         )
                     )
                   )
                 end and
                 if ^arg(:hide_finished_plans) do
                   not plan_finished
                 else
                   true
                 end and
                 if(^arg(:patients_only), do: exists(patients, true), else: true) and
                 if is_nil(^arg(:search)) do
                   true
                 else
                   contains(name_search_key, string_downcase(^arg(:search)))
                 end
             )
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
      authorize_if Chironium.CRM.Checks.PersonVisibleToActor
    end

    policy action([:create, :update, :destroy]) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end
  end

  attributes do
    attribute :name, {:array, Chironium.Datatypes.HumanName} do
      description "A name associated with the person"
      public? true
    end

    attribute :telecom, {:array, Chironium.Datatypes.ContactPoint} do
      description "A contact detail for the person (e.g. email, phone, etc.)"
      public? true
    end

    attribute :gender, Chironium.CRM.Person.AdministrativeGender do
      description "The gender of a person used for administrative purposes."
      public? true
    end

    attribute :birth_date, :date do
      description "The date on which the person was born"
      public? true
    end

    # TODO: active - should it be based on AshArchival status actually?
    # TODO: deceased, address, maritalStatus, photo, communication.language
  end

  relationships do
    # Not exposed publicly; used by PersonVisibleToActor to traverse care-team chains at the DB level.
    has_many :patients, Chironium.Health.Patient

    has_one :latest_subscription, Chironium.Subscriptions.Subscription do
      description "The person's subscription with the most recent start date."
      public? true
      from_many? true
      destination_attribute :subscriber_id
      sort start_date: :desc, id: :desc
    end
  end

  calculations do
    calculate :given_name_sort_key,
              :string,
              expr(fragment("lower((?)[1]->'given'->>0)", name)) do
      description "Lowercased key used to sort people by given name."
      public? true
    end

    calculate :family_name_sort_key,
              :string,
              expr(fragment("lower((?)[1]->>'family')", name)) do
      description "Lowercased key used to sort people by family name."
      public? true
    end

    # Mirrors formatPersonName on the client: the first name's text, else given names and family.
    calculate :name_search_key,
              :string,
              expr(
                fragment(
                  """
                  lower(COALESCE(
                    NULLIF((?)[1]->>'text', ''),
                    concat_ws(' ',
                      (SELECT string_agg(g, ' ') FROM jsonb_array_elements_text((?)[1]->'given') AS g),
                      (?)[1]->>'family')
                  ))
                  """,
                  name,
                  name,
                  name
                )
              )

    calculate :plan_finished, :boolean, Chironium.CRM.Person.Calculations.PlanFinished
  end
end
