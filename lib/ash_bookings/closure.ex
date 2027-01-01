defmodule AshBookings.Closure do
  @moduledoc """
  A period off, for one schedule or, without a schedule, for everyone.

      use AshBookings.Closure, schedule: MyApp.Schedule
  """

  defmacro __using__(opts) do
    quote do
      actions do
        defaults [:read, :destroy, create: [:starts_at, :ends_at, :reason, :schedule_id]]
      end

      validations do
        validate compare(:ends_at, greater_than: :starts_at),
          message: "The closure must end after it starts."
      end

      attributes do
        attribute :starts_at, :utc_datetime, allow_nil?: false, public?: true
        attribute :ends_at, :utc_datetime, allow_nil?: false, public?: true

        attribute :reason, :string do
          description "Shown to staff only, such as \"Public holiday\""
          public? true
          constraints max_length: 200
        end
      end

      relationships do
        belongs_to :schedule, unquote(opts[:schedule]), public?: true, attribute_public?: true
      end
    end
  end
end
