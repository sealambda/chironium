defmodule AshBookings.Schedule do
  @moduledoc """
  The calendar of one staff member, room or piece of equipment.

  The application adds what the schedule belongs to, and a boolean `bookable`
  calculation that says whether it is offered.

      use AshBookings.Schedule,
        service_schedule: MyApp.ServiceSchedule,
        working_hours: MyApp.WorkingHours,
        closure: MyApp.Closure
  """

  defmacro __using__(opts) do
    quote do
      actions do
        update :set_working_hours do
          description "Replaces the schedule's weekly hours."
          require_atomic? false
          accept []

          argument :working_hours, {:array, :map} do
            description "A list of `weekday`, `starts_at` and `ends_at`"
            allow_nil? false
          end

          validate AshBookings.Validations.SeparateHours
          change manage_relationship(:working_hours, :working_hours, type: :direct_control)
        end
      end

      attributes do
        attribute :kind, AshBookings.Types.ScheduleKind do
          allow_nil? false
          public? true
        end
      end

      relationships do
        has_many :working_hours, unquote(opts[:working_hours]) do
          description "Weekly hours. Without any, staff are never available, and rooms and equipment always are."
          public? true
          destination_attribute :schedule_id
          sort weekday: :asc, starts_at: :asc
        end

        has_many :closures, unquote(opts[:closure]) do
          public? true
          destination_attribute :schedule_id
          sort starts_at: :asc
        end

        has_many :service_schedules, unquote(opts[:service_schedule]) do
          destination_attribute :schedule_id
        end
      end
    end
  end
end
