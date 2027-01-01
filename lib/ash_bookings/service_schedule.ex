defmodule AshBookings.ServiceSchedule do
  @moduledoc """
  Links a service to a schedule that can provide it. A booking takes one
  schedule of each linked kind.

      use AshBookings.ServiceSchedule, service: MyApp.Service, schedule: MyApp.Schedule
  """

  defmacro __using__(opts) do
    quote do
      actions do
        defaults [:read, :destroy, create: [:service_id, :schedule_id]]
      end

      relationships do
        belongs_to :service, unquote(opts[:service]) do
          allow_nil? false
          attribute_public? true
        end

        belongs_to :schedule, unquote(opts[:schedule]) do
          allow_nil? false
          attribute_public? true
        end
      end

      identities do
        identity :unique_service_schedule, [:service_id, :schedule_id]
      end
    end
  end
end
