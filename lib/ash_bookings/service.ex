defmodule AshBookings.Service do
  @moduledoc """
  Something that can be booked, with its length, places and rules.

      use AshBookings.Service,
        schedule: MyApp.Schedule,
        service_schedule: MyApp.ServiceSchedule

  Pass `accept` with the names of the application's own fields that can be edited.
  """

  defmacro __using__(opts) do
    quote do
      actions do
        create :create do
          primary? true
          accept AshBookings.Service.fields() ++ unquote(opts[:accept] || [])
          argument :schedule_ids, {:array, :uuid}, default: []
          change manage_relationship(:schedule_ids, :schedules, type: :append_and_remove)
        end

        update :update do
          primary? true
          require_atomic? false
          accept AshBookings.Service.fields() ++ unquote(opts[:accept] || [])

          argument :schedule_ids, {:array, :uuid} do
            description "Replaces the schedules that can provide the service. Leave out to keep them."
          end

          change manage_relationship(:schedule_ids, :schedules, type: :append_and_remove)
        end
      end

      attributes do
        attribute :name, :string do
          allow_nil? false
          public? true
          constraints max_length: 100
        end

        attribute :duration_minutes, :integer do
          allow_nil? false
          public? true
          constraints min: 5, max: 720
        end

        attribute :places, :integer do
          description "How many clients fit in one appointment; more than 1 makes it a group session"
          allow_nil? false
          public? true
          default 1
          constraints min: 1, max: 500
        end

        attribute :setup_minutes, :integer do
          description "Time taken before each appointment"
          allow_nil? false
          public? true
          default 0
          constraints min: 0, max: 240
        end

        attribute :cleanup_minutes, :integer do
          description "Time taken after each appointment"
          allow_nil? false
          public? true
          default 0
          constraints min: 0, max: 240
        end

        attribute :interval_minutes, :integer do
          description "Minutes between the start times offered"
          allow_nil? false
          public? true
          default 15
          constraints min: 5, max: 240
        end

        attribute :horizon_days, :integer do
          description "How many days ahead clients can book online"
          allow_nil? false
          public? true
          default 60
          constraints min: 1, max: 365
        end

        attribute :minimum_notice_minutes, :integer do
          description "How long before the start clients must book online"
          allow_nil? false
          public? true
          default 120
          constraints min: 0, max: 43_200
        end

        attribute :cancellation_notice_minutes, :integer do
          description "How long before the start clients can still cancel online"
          allow_nil? false
          public? true
          default 1440
          constraints min: 0, max: 43_200
        end

        attribute :staff_only, :boolean do
          description "Hides the service from online booking"
          allow_nil? false
          public? true
          default false
        end
      end

      relationships do
        has_many :service_schedules, unquote(opts[:service_schedule]) do
          destination_attribute :service_id
        end

        many_to_many :schedules, unquote(opts[:schedule]) do
          description "Staff, rooms and equipment that can provide the service"
          public? true
          through unquote(opts[:service_schedule])
          source_attribute_on_join_resource :service_id
          destination_attribute_on_join_resource :schedule_id
        end
      end
    end
  end

  @doc false
  def fields do
    [
      :name,
      :duration_minutes,
      :places,
      :setup_minutes,
      :cleanup_minutes,
      :interval_minutes,
      :horizon_days,
      :minimum_notice_minutes,
      :cancellation_notice_minutes,
      :staff_only
    ]
  end
end
